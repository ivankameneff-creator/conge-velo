package fr.zenleave.congevelo;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/** Pont entre index.html et le widget d'écran d'accueil. */
@CapacitorPlugin(name = "VeloWidget")
public class VeloWidgetPlugin extends Plugin {

    @PluginMethod
    public void publish(PluginCall call) {
        String user = call.getString("user");
        if (user == null || user.isEmpty()) {
            call.reject("user manquant");
            return;
        }
        try {
            VeloWidgetStore.publish(
                getContext(),
                user,
                call.getArray("days", new JSArray()),
                call.getArray("leave", new JSArray())
            );
            VeloWidgetProvider.refresh(getContext());
            call.resolve();
        } catch (JSONException e) {
            call.reject("Publication impossible", e);
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        VeloWidgetStore.clear(getContext());
        VeloWidgetProvider.refresh(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSObject result = new JSObject();
        result.put("days", VeloWidgetStore.pending(getContext(), call.getString("user", "")));
        call.resolve(result);
    }

    @PluginMethod
    public void ack(PluginCall call) {
        try {
            VeloWidgetStore.ack(getContext(), call.getString("user", ""), call.getString("date", ""), call.getBoolean("velo"));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Accusé impossible", e);
        }
    }
}
