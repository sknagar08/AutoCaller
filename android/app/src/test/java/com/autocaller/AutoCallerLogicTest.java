package com.autocaller;

import org.junit.Test;

import java.util.Calendar;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

/**
 * JVM unit tests for scheduling math, dated schedule parsing, and phone normalization.
 */
public class AutoCallerLogicTest {

    @Test
    public void normalizePhoneNumber_handlesValidAndInvalidInputs() {
        assertEquals("+15551234567", CallEligibilityValidator.normalizePhoneNumber("+1 (555) 123-4567"));
        assertEquals("9876543210", CallEligibilityValidator.normalizePhoneNumber("98765 43210"));
        assertEquals("", CallEligibilityValidator.normalizePhoneNumber(""));
        assertEquals("", CallEligibilityValidator.normalizePhoneNumber("12"));
        assertEquals("", CallEligibilityValidator.normalizePhoneNumber("1234567890123456"));
        assertEquals("", CallEligibilityValidator.normalizePhoneNumber("*123#"));
        assertEquals("", CallEligibilityValidator.normalizePhoneNumber("call-mom"));
    }

    @Test
    public void computeNextTrigger_schedulesTodayWhenInFuture() {
        Calendar now = Calendar.getInstance();
        now.set(2026, Calendar.JUNE, 10, 4, 45, 30);
        now.set(Calendar.MILLISECOND, 0);

        long trigger = AlarmScheduler.computeNextTriggerTimeMillis(5, 0, now.getTimeInMillis(), false);
        Calendar result = Calendar.getInstance();
        result.setTimeInMillis(trigger);

        assertEquals(2026, result.get(Calendar.YEAR));
        assertEquals(Calendar.JUNE, result.get(Calendar.MONTH));
        assertEquals(10, result.get(Calendar.DAY_OF_MONTH));
        assertEquals(5, result.get(Calendar.HOUR_OF_DAY));
        assertEquals(0, result.get(Calendar.MINUTE));
        assertEquals(0, result.get(Calendar.SECOND));
    }

    @Test
    public void computeNextTrigger_schedulesTomorrowWhenAlreadyPassed() {
        Calendar now = Calendar.getInstance();
        now.set(2026, Calendar.JUNE, 10, 5, 0, 0);
        now.set(Calendar.MILLISECOND, 0);

        long trigger = AlarmScheduler.computeNextTriggerTimeMillis(5, 0, now.getTimeInMillis(), false);
        Calendar result = Calendar.getInstance();
        result.setTimeInMillis(trigger);

        assertEquals(11, result.get(Calendar.DAY_OF_MONTH));
        assertEquals(5, result.get(Calendar.HOUR_OF_DAY));
        assertEquals(0, result.get(Calendar.MINUTE));
    }

    @Test
    public void computeNextTrigger_forceNextDayPreventsEarlyClockDriftRetrigger() {
        Calendar now = Calendar.getInstance();
        now.set(2026, Calendar.JUNE, 10, 4, 59, 59);
        now.set(Calendar.MILLISECOND, 900);

        long trigger = AlarmScheduler.computeNextTriggerTimeMillis(5, 0, now.getTimeInMillis(), true);
        Calendar result = Calendar.getInstance();
        result.setTimeInMillis(trigger);

        assertEquals(11, result.get(Calendar.DAY_OF_MONTH));
        assertTrue(trigger > now.getTimeInMillis() + 3600_000L);
    }

    @Test
    public void computeDatedTrigger_parsesValidDateAndRejectsInvalid() {
        long ms = AlarmScheduler.computeDatedTriggerTimeMillis("2026-12-15", 9, 30);
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(ms);

        assertEquals(2026, cal.get(Calendar.YEAR));
        assertEquals(Calendar.DECEMBER, cal.get(Calendar.MONTH));
        assertEquals(15, cal.get(Calendar.DAY_OF_MONTH));
        assertEquals(9, cal.get(Calendar.HOUR_OF_DAY));
        assertEquals(30, cal.get(Calendar.MINUTE));
        assertEquals(0, cal.get(Calendar.SECOND));

        assertEquals(-1L, AlarmScheduler.computeDatedTriggerTimeMillis("bad-date", 9, 30));
        assertEquals(-1L, AlarmScheduler.computeDatedTriggerTimeMillis("2026-02-30", 9, 30));
    }
}
