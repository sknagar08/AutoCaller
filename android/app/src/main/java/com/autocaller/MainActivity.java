package com.autocaller;

import android.os.Bundle;

import com.facebook.react.ReactActivity;
import com.facebook.react.ReactActivityDelegate;
import com.facebook.react.defaults.DefaultReactActivityDelegate;

/**
 * Pure Java MainActivity for Auto Caller.
 */
public class MainActivity extends ReactActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Required by react-native-screens to avoid state restoration crashes on Android
        super.onCreate(null);
    }

    @Override
    protected String getMainComponentName() {
        return "AutoCaller";
    }

    @Override
    protected ReactActivityDelegate createReactActivityDelegate() {
        return new DefaultReactActivityDelegate(this, getMainComponentName());
    }
}
