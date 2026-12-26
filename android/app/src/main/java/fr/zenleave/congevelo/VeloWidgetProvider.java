package fr.zenleave.congevelo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

/** Widget « Jours à vélo » : compteur du mois, semaine en cours et bouton du jour. */
public class VeloWidgetProvider extends AppWidgetProvider {

    private static final String ACTION_TAP = "fr.zenleave.congevelo.VELO_TAP";
    private static final String ACTION_DAY = "fr.zenleave.congevelo.VELO_DAY";
    private static final String EXTRA_DATE = "date";
    private static final String EXTRA_VELO = "velo";
    private static final int WEEK_MIN_WIDTH_DP = 290;
    private static final int[] WEEK = {
        R.id.widget_d1, R.id.widget_d2, R.id.widget_d3, R.id.widget_d4, R.id.widget_d5, R.id.widget_d6, R.id.widget_d7
    };

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (ACTION_TAP.equals(action)) {
            onTap(context, intent);
            refresh(context);
        } else if (
            ACTION_DAY.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
        ) {
            refresh(context);
        } else {
            super.onReceive(context, intent);
        }
    }

    private static void onTap(Context context, Intent intent) {
        String today = iso(Calendar.getInstance());
        boolean velo = intent.getBooleanExtra(EXTRA_VELO, true);
        // Un « Annuler » affiché la veille ne doit rien changer à aujourd'hui.
        if (!velo && !today.equals(intent.getStringExtra(EXTRA_DATE))) return;
        if (velo && VeloWidgetStore.snapshot(context).leave.contains(today)) return;
        VeloWidgetStore.tap(context, today, velo);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, render(context, manager.getAppWidgetOptions(id)));
        scheduleNextDay(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, render(context, options));
    }

    @Override
    public void onDisabled(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.cancel(dayIntent(context));
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, VeloWidgetProvider.class));
        if (ids.length == 0) return;
        for (int id : ids) manager.updateAppWidget(id, render(context, manager.getAppWidgetOptions(id)));
        scheduleNextDay(context);
    }

    private static RemoteViews render(Context context, Bundle options) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_velo);
        VeloWidgetStore.Snapshot data = VeloWidgetStore.snapshot(context);
        Calendar now = Calendar.getInstance();
        String today = iso(now);
        PendingIntent open = openIntent(context);

        views.setOnClickPendingIntent(R.id.widget_root, open);
        views.setTextViewText(
            R.id.widget_month,
            context.getString(R.string.widget_month, new SimpleDateFormat("LLLL", Locale.FRENCH).format(now.getTime()))
        );

        if (!data.ready) {
            views.setTextViewText(R.id.widget_count, context.getString(R.string.widget_connect));
            views.setViewVisibility(R.id.widget_week, View.GONE);
            button(views, context.getString(R.string.widget_open), R.drawable.widget_button_off, open);
            return views;
        }

        int count = 0;
        for (String date : data.velo) if (date.startsWith(today.substring(0, 7))) count++;
        views.setTextViewText(R.id.widget_count, context.getString(count > 1 ? R.string.widget_days : R.string.widget_day, count));

        boolean wide = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) >= WEEK_MIN_WIDTH_DP;
        views.setViewVisibility(R.id.widget_week, wide ? View.VISIBLE : View.GONE);
        Calendar day = (Calendar) now.clone();
        day.add(Calendar.DAY_OF_MONTH, -((now.get(Calendar.DAY_OF_WEEK) + 5) % 7));
        for (int id : WEEK) {
            String date = iso(day);
            boolean velo = data.velo.contains(date);
            views.setInt(
                id,
                "setBackgroundResource",
                velo ? R.drawable.widget_day_on : date.equals(today) ? R.drawable.widget_day_today : R.drawable.widget_day_off
            );
            String name = new SimpleDateFormat("EEEE", Locale.FRENCH).format(day.getTime());
            views.setContentDescription(id, context.getString(velo ? R.string.widget_day_on : R.string.widget_day_off, name));
            day.add(Calendar.DAY_OF_MONTH, 1);
        }

        if (data.leave.contains(today)) {
            button(views, context.getString(R.string.widget_leave), R.drawable.widget_button_off, open);
        } else if (data.velo.contains(today)) {
            button(views, context.getString(R.string.widget_undo), R.drawable.widget_button_off, tapIntent(context, today, false));
        } else {
            button(views, context.getString(R.string.widget_add), R.drawable.widget_button_on, tapIntent(context, today, true));
        }
        return views;
    }

    private static void button(RemoteViews views, String text, int background, PendingIntent click) {
        views.setTextViewText(R.id.widget_button, text);
        views.setInt(R.id.widget_button, "setBackgroundResource", background);
        views.setOnClickPendingIntent(R.id.widget_button, click);
    }

    private static PendingIntent openIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent tapIntent(Context context, String date, boolean velo) {
        Intent intent = new Intent(context, VeloWidgetProvider.class)
            .setAction(ACTION_TAP)
            .putExtra(EXTRA_DATE, date)
            .putExtra(EXTRA_VELO, velo);
        return PendingIntent.getBroadcast(
            context,
            velo ? 1 : 2,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static PendingIntent dayIntent(Context context) {
        Intent intent = new Intent(context, VeloWidgetProvider.class).setAction(ACTION_DAY);
        return PendingIntent.getBroadcast(context, 3, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Redessine peu après minuit, sans réveiller le téléphone. */
    private static void scheduleNextDay(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        Calendar next = Calendar.getInstance();
        next.add(Calendar.DAY_OF_MONTH, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 5);
        alarms.set(AlarmManager.RTC, next.getTimeInMillis(), dayIntent(context));
    }

    private static String iso(Calendar day) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(day.getTime());
    }
}
