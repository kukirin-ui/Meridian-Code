# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/ToolCallXml$ParsedToolCall.smali, whole file (lines 1-44)
.class public final Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/ToolCallXml;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "ParsedToolCall"
.end annotation


# instance fields
.field public final arguments:Ljava/lang/String;

.field public final id:Ljava/lang/String;

.field public final name:Ljava/lang/String;


# direct methods
.method public constructor <init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->id:Ljava/lang/String;

    iput-object p2, p0, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->name:Ljava/lang/String;

    if-nez p3, :cond_0

    const-string p3, "{}"

    :cond_0
    iput-object p3, p0, Lcom/meridian/shell/agent/ToolCallXml$ParsedToolCall;->arguments:Ljava/lang/String;

    return-void
.end method
