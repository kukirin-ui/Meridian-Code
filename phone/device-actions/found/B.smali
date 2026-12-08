# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/B.smali, whole file (lines 1-44)
.class public final Lcom/meridian/shell/B;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Ljava/lang/Runnable;


# instance fields
.field public final synthetic a:Lcom/meridian/shell/MainActivity$Deck;


# direct methods
.method public constructor <init>(Lcom/meridian/shell/MainActivity$Deck;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/B;->a:Lcom/meridian/shell/MainActivity$Deck;

    return-void
.end method


# virtual methods
.method public final run()V
    .locals 2

    iget-object v0, p0, Lcom/meridian/shell/B;->a:Lcom/meridian/shell/MainActivity$Deck;

    iget-object v0, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v0, v0, Lcom/meridian/shell/MainActivity;->b:Landroid/webkit/WebView;

    if-eqz v0, :cond_0

    const/4 v1, 0x3

    invoke-virtual {v0, v1}, Landroid/view/View;->performHapticFeedback(I)Z

    :cond_0
    return-void
.end method
