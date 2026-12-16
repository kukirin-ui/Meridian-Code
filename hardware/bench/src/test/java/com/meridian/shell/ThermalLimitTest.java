package com.meridian.shell;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class ThermalLimitTest {
    @Test public void unknownOrInvalidSamplesFailClosed() {
        assertTrue(ThermalLimit.reached(null, 42f));
        assertTrue(ThermalLimit.reached(new double[0], 42f));
        assertTrue(ThermalLimit.reached(new double[] {Double.NaN, Double.POSITIVE_INFINITY}, 42f));
        assertTrue(ThermalLimit.reached(new double[] {38d}, Float.NaN));
    }

    @Test public void validSamplesUseTheHottestReading() {
        assertFalse(ThermalLimit.reached(new double[] {31d, 37.5d, 39d}, 42f));
        assertTrue(ThermalLimit.reached(new double[] {31d, 42d}, 42f));
        assertTrue(ThermalLimit.reached(new double[] {31d, 46d}, 42f));
    }

    @Test public void negativeTemperaturesRemainValidReadings() {
        assertFalse(ThermalLimit.reached(new double[] {-5d, -2d}, 42f));
    }
}
