# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/ParallelReply$Slot.smali, whole file (lines 1-52)
.class final Lcom/meridian/shell/agent/ParallelReply$Slot;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/ParallelReply;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "Slot"
.end annotation


# instance fields
.field volatile cancelled:Z

.field final done:Ljava/util/concurrent/CountDownLatch;

.field volatile result:Lcom/meridian/shell/agent/ParallelReply$Result;


# direct methods
.method private constructor <init>()V
    .locals 2

    .line 2
    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    .line 3
    new-instance v0, Ljava/util/concurrent/CountDownLatch;

    const/4 v1, 0x1

    invoke-direct {v0, v1}, Ljava/util/concurrent/CountDownLatch;-><init>(I)V

    iput-object v0, p0, Lcom/meridian/shell/agent/ParallelReply$Slot;->done:Ljava/util/concurrent/CountDownLatch;

    return-void
.end method

.method public synthetic constructor <init>(I)V
    .locals 0

    .line 1
    invoke-direct {p0}, Lcom/meridian/shell/agent/ParallelReply$Slot;-><init>()V

    return-void
.end method
