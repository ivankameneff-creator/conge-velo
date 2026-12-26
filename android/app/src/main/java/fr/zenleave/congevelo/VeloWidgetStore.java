package fr.zenleave.congevelo;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Données partagées entre l'appli et le widget. Aucun identifiant ni jeton n'y est stocké.
 * - "state" : dernière copie du calendrier publiée par l'appli.
 * - "pending" : journées touchées dans le widget, par utilisateur, en attente de reprise par l'appli.
 */
final class VeloWidgetStore {

    private static final String PREFS = "velo_widget";
    private static final String STATE = "state";
    private static final String PENDING = "pending";

    static final class Snapshot {
        boolean ready = false;
        final Set<String> velo = new HashSet<>();
        final Set<String> leave = new HashSet<>();
    }

    private VeloWidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject read(Context context, String key) {
        try {
            return new JSONObject(prefs(context).getString(key, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static synchronized void publish(Context context, String user, JSONArray days, JSONArray leave) throws JSONException {
        JSONObject state = new JSONObject();
        state.put("user", user);
        state.put("days", days);
        state.put("leave", leave);
        prefs(context).edit().putString(STATE, state.toString()).commit();
    }

    /** Déconnexion : le widget n'affiche plus rien, les journées en attente restent liées à leur compte. */
    static synchronized void clear(Context context) {
        prefs(context).edit().remove(STATE).commit();
    }

    static synchronized JSONObject pending(Context context, String user) {
        JSONObject mine = read(context, PENDING).optJSONObject(user);
        return mine == null ? new JSONObject() : mine;
    }

    /** Note une journée depuis le widget. */
    static synchronized void tap(Context context, String date, boolean velo) {
        String user = read(context, STATE).optString("user", "");
        if (user.isEmpty()) return;
        try {
            JSONObject mine = pending(context, user);
            mine.put(date, velo);
            savePending(context, user, mine);
        } catch (JSONException ignored) {
            // Une date et un booléen sont toujours valides en JSON.
        }
    }

    /** L'appli a repris cette journée. Si expected est fourni, un appui plus récent n'est pas effacé. */
    static synchronized void ack(Context context, String user, String date, Boolean expected) throws JSONException {
        JSONObject mine = pending(context, user);
        if (!mine.has(date)) return;
        if (expected != null && mine.optBoolean(date) != expected) return;
        mine.remove(date);
        savePending(context, user, mine);
    }

    private static void savePending(Context context, String user, JSONObject mine) throws JSONException {
        JSONObject all = read(context, PENDING);
        if (mine.length() == 0) all.remove(user);
        else all.put(user, mine);
        prefs(context).edit().putString(PENDING, all.toString()).commit();
    }

    /** Ce que le widget affiche : la copie de l'appli, corrigée des appuis en attente. */
    static synchronized Snapshot snapshot(Context context) {
        Snapshot result = new Snapshot();
        JSONObject state = read(context, STATE);
        String user = state.optString("user", "");
        if (user.isEmpty()) return result;
        result.ready = true;
        addAll(result.velo, state.optJSONArray("days"));
        addAll(result.leave, state.optJSONArray("leave"));
        JSONObject mine = pending(context, user);
        for (Iterator<String> keys = mine.keys(); keys.hasNext();) {
            String date = keys.next();
            if (mine.optBoolean(date) && !result.leave.contains(date)) result.velo.add(date);
            else result.velo.remove(date);
        }
        return result;
    }

    private static void addAll(Set<String> target, JSONArray source) {
        if (source == null) return;
        for (int i = 0; i < source.length(); i++) target.add(source.optString(i));
    }
}
