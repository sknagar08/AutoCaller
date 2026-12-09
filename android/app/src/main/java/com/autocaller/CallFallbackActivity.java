package com.autocaller;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

/**
 * Compliant user-initiated fallback Activity opened ONLY when the user taps
 * the high-priority fallback notification. Because the user tapped the notification
 * PendingIntent, this Activity runs in an interactive foreground context, allowing
 * TelecomManager.placeCall() or ACTION_DIAL without violating BAL restrictions.
 */
public class CallFallbackActivity extends AppCompatActivity {
    public static final String EXTRA_CONTACT_NAME = "extra_contact_name";
    public static final String EXTRA_PHONE_NUMBER = "extra_phone_number";
    public static final String EXTRA_REASON = "extra_reason";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        String contactName = getIntent().getStringExtra(EXTRA_CONTACT_NAME);
        String phoneNumber = getIntent().getStringExtra(EXTRA_PHONE_NUMBER);
        String reason = getIntent().getStringExtra(EXTRA_REASON);

        String displayName = (contactName != null && !contactName.trim().isEmpty())
                ? contactName
                : "Scheduled Contact";
        String safeNumber = phoneNumber != null ? phoneNumber : "";
        String safeReason = (reason != null && !reason.trim().isEmpty())
                ? reason
                : "Tap below to place your scheduled call.";

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0F172A"));
        int pad = dp(24);
        root.setPadding(pad, pad, pad, pad);

        TextView badge = new TextView(this);
        badge.setText("AUTO CALLER • READY TO CALL");
        badge.setTextColor(Color.parseColor("#38BDF8"));
        badge.setTextSize(12f);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView title = new TextView(this);
        title.setText(displayName);
        title.setTextColor(Color.WHITE);
        title.setTextSize(24f);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(12), 0, dp(6));
        root.addView(title);

        TextView numberView = new TextView(this);
        numberView.setText(safeNumber);
        numberView.setTextColor(Color.parseColor("#CBD5E1"));
        numberView.setTextSize(18f);
        numberView.setGravity(Gravity.CENTER);
        numberView.setPadding(0, 0, 0, dp(16));
        root.addView(numberView);

        TextView reasonView = new TextView(this);
        reasonView.setText(safeReason);
        reasonView.setTextColor(Color.parseColor("#94A3B8"));
        reasonView.setTextSize(14f);
        reasonView.setGravity(Gravity.CENTER);
        reasonView.setPadding(0, 0, 0, dp(28));
        root.addView(reasonView);

        Button callButton = new Button(this);
        callButton.setText("Place Call Now");
        callButton.setBackgroundColor(Color.parseColor("#0EA5E9"));
        callButton.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams btnParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        btnParams.bottomMargin = dp(12);
        callButton.setLayoutParams(btnParams);
        callButton.setOnClickListener(v -> {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.CALL_PHONE)
                    == PackageManager.PERMISSION_GRANTED) {
                CallInitiator.CallAttemptResult result = CallInitiator.attemptCall(
                        this,
                        safeNumber,
                        displayName,
                        false,
                        false,
                        true);
                if (!result.initiated) {
                    Toast.makeText(this, result.detail, Toast.LENGTH_LONG).show();
                }
            } else {
                // Fallback to system dialer pre-filled with the number if CALL_PHONE is missing.
                Intent dialIntent = new Intent(Intent.ACTION_DIAL,
                        Uri.fromParts("tel", safeNumber, null));
                startActivity(dialIntent);
            }
            finish();
        });
        root.addView(callButton);

        Button dismissButton = new Button(this);
        dismissButton.setText("Dismiss");
        dismissButton.setBackgroundColor(Color.parseColor("#1E293B"));
        dismissButton.setTextColor(Color.parseColor("#E2E8F0"));
        dismissButton.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        dismissButton.setOnClickListener(v -> finish());
        root.addView(dismissButton);

        setContentView(root);
    }

    private int dp(int value) {
        float density = getResources().getDisplayMetrics().density;
        return Math.round(value * density);
    }
}
