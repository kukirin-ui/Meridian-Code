# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/ParallelReply$Result.smali, whole file (lines 1-39)
.class final Lcom/meridian/shell/agent/ParallelReply$Result;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/ParallelReply;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "Result"
.end annotation


# instance fields
.field final command:Ljava/lang/String;

.field final exit:I

.field final output:Ljava/lang/String;


# direct methods
.method public constructor <init>(ILjava/lang/String;Ljava/lang/String;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput p1, p0, Lcom/meridian/shell/agent/ParallelReply$Result;->exit:I

    iput-object p2, p0, Lcom/meridian/shell/agent/ParallelReply$Result;->output:Ljava/lang/String;

    iput-object p3, p0, Lcom/meridian/shell/agent/ParallelReply$Result;->command:Ljava/lang/String;

    return-void
.end method
