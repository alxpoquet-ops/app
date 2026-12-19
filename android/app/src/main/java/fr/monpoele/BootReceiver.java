package fr.monpoele;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Relance le service au démarrage du téléphone, pour que le programme continue. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
            PoeleService.start(ctx);
        }
    }
}
