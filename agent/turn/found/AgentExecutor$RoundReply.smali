# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentExecutor$RoundReply.smali, whole file (lines 1-65)
.class final Lcom/meridian/shell/agent/AgentExecutor$RoundReply;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/AgentExecutor;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "RoundReply"
.end annotation


# instance fields
.field calls:Ljava/util/List;
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "Ljava/util/List<",
            "Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;",
            ">;"
        }
    .end annotation
.end field

.field content:Ljava/lang/String;

.field costUsd:D

.field tokens:J


# direct methods
.method private constructor <init>()V
    .locals 1

    .line 2
    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    .line 3
    const-string v0, ""

    iput-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->content:Ljava/lang/String;

    .line 4
    new-instance v0, Ljava/util/ArrayList;

    invoke-direct {v0}, Ljava/util/ArrayList;-><init>()V

    iput-object v0, p0, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;->calls:Ljava/util/List;

    return-void
.end method

.method public synthetic constructor <init>(I)V
    .locals 0

    .line 1
    invoke-direct {p0}, Lcom/meridian/shell/agent/AgentExecutor$RoundReply;-><init>()V

    return-void
.end method
