package com.autocaller;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;

import java.util.HashMap;
import java.util.Map;

/**
 * Registers AutoCallerModule via BaseReactPackage for React Native 0.88+
 * New Architecture compatibility (TurboModule interop layer).
 */
public class AutoCallerPackage extends BaseReactPackage {

    @Nullable
    @Override
    public NativeModule getModule(
            @NonNull String name,
            @NonNull ReactApplicationContext reactContext) {
        if (AutoCallerModule.MODULE_NAME.equals(name)) {
            return new AutoCallerModule(reactContext);
        }
        return null;
    }

    @NonNull
    @Override
    public ReactModuleInfoProvider getReactModuleInfoProvider() {
        return () -> {
            Map<String, ReactModuleInfo> map = new HashMap<>();
            map.put(
                    AutoCallerModule.MODULE_NAME,
                    new ReactModuleInfo(
                            AutoCallerModule.MODULE_NAME,
                            AutoCallerModule.class.getName(),
                            false,
                            false,
                            false,
                            false));
            return map;
        };
    }
}
