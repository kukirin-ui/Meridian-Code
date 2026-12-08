# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentEvents.smali, whole file (lines 1-33)
.class public interface abstract Lcom/meridian/shell/agent/AgentEvents;
.super Ljava/lang/Object;
.source "SourceFile"


# static fields
.field public static final NONE:Lcom/meridian/shell/agent/AgentEvents;


# direct methods
.method static constructor <clinit>()V
    .locals 1

    new-instance v0, Lcom/meridian/shell/agent/AgentEvents$1;

    invoke-direct {v0}, Lcom/meridian/shell/agent/AgentEvents$1;-><init>()V

    sput-object v0, Lcom/meridian/shell/agent/AgentEvents;->NONE:Lcom/meridian/shell/agent/AgentEvents;

    return-void
.end method


# virtual methods
.method public abstract cancelled()Z
.end method

.method public abstract status(Ljava/lang/String;)V
.end method

.method public abstract token(Ljava/lang/String;)V
.end method
