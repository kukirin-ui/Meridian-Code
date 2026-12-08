# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/LocalModelPort.smali, whole file (lines 1-30)
.class public interface abstract Lcom/meridian/shell/agent/LocalModelPort;
.super Ljava/lang/Object;
.source "SourceFile"


# virtual methods
.method public abstract generate(Ljava/util/List;IFLjava/util/List;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "(",
            "Ljava/util/List<",
            "[",
            "Ljava/lang/String;",
            ">;IF",
            "Ljava/util/List<",
            "Ljava/lang/String;",
            ">;",
            "Lcom/meridian/shell/agent/AgentEvents;",
            ")",
            "Ljava/lang/String;"
        }
    .end annotation
.end method

.method public abstract heatReason()Ljava/lang/String;
.end method

.method public abstract prepare(Lorg/json/JSONObject;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;
.end method
