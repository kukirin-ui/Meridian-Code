# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentPlan$Step.smali, whole file (lines 1-33)
.class public final Lcom/meridian/shell/agent/AgentPlan$Step;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/AgentPlan;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "Step"
.end annotation


# instance fields
.field public id:Ljava/lang/String;

.field public status:Ljava/lang/String;

.field public title:Ljava/lang/String;


# direct methods
.method public constructor <init>()V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method
