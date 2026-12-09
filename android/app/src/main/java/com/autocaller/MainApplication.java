package com.autocaller;

import android.app.Application;

import com.facebook.react.PackageList;
import com.facebook.react.ReactApplication;
import com.facebook.react.ReactHost;
import com.facebook.react.ReactNativeApplicationEntryPoint;
import com.facebook.react.ReactPackage;
import com.facebook.react.common.build.ReactBuildConfig;
import com.facebook.react.defaults.DefaultReactHost;

import java.util.Collections;
import java.util.List;

import kotlin.Unit;

/**
 * Pure Java MainApplication registering autolinked packages and AutoCallerPackage.
 */
public class MainApplication extends Application implements ReactApplication {

    private ReactHost mReactHost;

    @Override
    public ReactHost getReactHost() {
        if (mReactHost == null) {
            List<ReactPackage> packages = new PackageList(this).getPackages();
            packages.add(new AutoCallerPackage());
            mReactHost = DefaultReactHost.getDefaultReactHost(
                    getApplicationContext(),
                    packages,
                    "index",
                    "index.android.bundle",
                    null,
                    null,
                    ReactBuildConfig.DEBUG,
                    Collections.emptyList(),
                    exception -> {
                        throw new RuntimeException(exception);
                    },
                    null);
        }
        return mReactHost;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ReactNativeApplicationEntryPoint.loadReactNative(this);
        CallNotificationHelper.ensureChannel(this);
    }
}
