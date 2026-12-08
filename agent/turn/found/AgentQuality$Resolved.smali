# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentQuality$Resolved.smali, whole file (lines 1-43)
.class public final Lcom/meridian/shell/agent/AgentQuality$Resolved;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/AgentQuality;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "Resolved"
.end annotation


# instance fields
.field public final minCostCapUsd:D

.field public final mode:Lcom/meridian/shell/agent/AgentQuality$Mode;

.field public final review:Z

.field public final stepBudget:I


# direct methods
.method public constructor <init>(Lcom/meridian/shell/agent/AgentQuality$Mode;IZD)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/agent/AgentQuality$Resolved;->mode:Lcom/meridian/shell/agent/AgentQuality$Mode;

    iput p2, p0, Lcom/meridian/shell/agent/AgentQuality$Resolved;->stepBudget:I

    iput-boolean p3, p0, Lcom/meridian/shell/agent/AgentQuality$Resolved;->review:Z

    iput-wide p4, p0, Lcom/meridian/shell/agent/AgentQuality$Resolved;->minCostCapUsd:D

    return-void
.end method
