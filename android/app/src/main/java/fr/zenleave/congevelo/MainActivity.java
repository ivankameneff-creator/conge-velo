package fr.zenleave.congevelo;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VeloWidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
