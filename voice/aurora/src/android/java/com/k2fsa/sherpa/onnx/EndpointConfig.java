package com.k2fsa.sherpa.onnx;

/** sherpa-onnx v2.0.3 Kotlin API, data class EndpointConfig, in Java: the same fields, which the native library reads by name. */
public class EndpointConfig {
    public EndpointRule rule1 = new EndpointRule(false, 2.4f, 0.0f);
    public EndpointRule rule2 = new EndpointRule(true, 1.4f, 0.0f);
    public EndpointRule rule3 = new EndpointRule(false, 0.0f, 20.0f);
    public EndpointConfig() { }
    public EndpointConfig(EndpointRule rule1, EndpointRule rule2, EndpointRule rule3) { this.rule1 = rule1; this.rule2 = rule2; this.rule3 = rule3; }
}
