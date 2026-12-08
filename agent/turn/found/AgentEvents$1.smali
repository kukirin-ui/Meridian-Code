# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentEvents$1.smali, whole file (lines 1-50)
.class Lcom/meridian/shell/agent/AgentEvents$1;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Lcom/meridian/shell/agent/AgentEvents;


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/AgentEvents;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x1
    name = null
.end annotation


# direct methods
.method public constructor <init>()V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method


# virtual methods
.method public cancelled()Z
    .locals 1

    const/4 v0, 0x0

    return v0
.end method

.method public status(Ljava/lang/String;)V
    .locals 0

    return-void
.end method

.method public token(Ljava/lang/String;)V
    .locals 0

    return-void
.end method
