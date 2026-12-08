# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/k.smali, whole file (lines 1-212)
.class public final Lcom/meridian/shell/k;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Landroid/speech/RecognitionListener;


# instance fields
.field public final synthetic a:Lcom/meridian/shell/MainActivity;


# direct methods
.method public constructor <init>(Lcom/meridian/shell/MainActivity;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/k;->a:Lcom/meridian/shell/MainActivity;

    return-void
.end method


# virtual methods
.method public final onBeginningOfSpeech()V
    .locals 0

    return-void
.end method

.method public final onBufferReceived([B)V
    .locals 0

    return-void
.end method

.method public final onEndOfSpeech()V
    .locals 0

    return-void
.end method

.method public final onError(I)V
    .locals 2

    const/4 v0, 0x0

    iget-object v1, p0, Lcom/meridian/shell/k;->a:Lcom/meridian/shell/MainActivity;

    iput-boolean v0, v1, Lcom/meridian/shell/MainActivity;->t:Z

    iget-boolean v0, v1, Lcom/meridian/shell/MainActivity;->u:Z

    if-eqz v0, :cond_2

    iget-boolean v0, v1, Lcom/meridian/shell/MainActivity;->s:Z

    if-nez v0, :cond_0

    goto :goto_0

    :cond_0
    const/16 v0, 0x9

    if-ne p1, v0, :cond_1

    return-void

    :cond_1
    invoke-virtual {v1}, Lcom/meridian/shell/MainActivity;->J()V

    :cond_2
    :goto_0
    return-void
.end method

.method public final onEvent(ILandroid/os/Bundle;)V
    .locals 0

    return-void
.end method

.method public final onPartialResults(Landroid/os/Bundle;)V
    .locals 3

    if-nez p1, :cond_0

    const/4 p1, 0x0

    goto :goto_0

    :cond_0
    const-string v0, "results_recognition"

    invoke-virtual {p1, v0}, Landroid/os/Bundle;->getStringArrayList(Ljava/lang/String;)Ljava/util/ArrayList;

    move-result-object p1

    :goto_0
    if-eqz p1, :cond_1

    invoke-virtual {p1}, Ljava/util/ArrayList;->isEmpty()Z

    move-result v0

    if-nez v0, :cond_1

    const/4 v0, 0x0

    invoke-virtual {p1, v0}, Ljava/util/ArrayList;->get(I)Ljava/lang/Object;

    move-result-object p1

    check-cast p1, Ljava/lang/String;

    sget-object v1, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    iget-object v1, p0, Lcom/meridian/shell/k;->a:Lcom/meridian/shell/MainActivity;

    invoke-virtual {v1}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    invoke-static {p1}, Lcom/meridian/shell/MainActivity;->z(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    new-instance v2, Lcom/meridian/shell/n;

    invoke-direct {v2, v1, p1, v0}, Lcom/meridian/shell/n;-><init>(Lcom/meridian/shell/MainActivity;Ljava/lang/String;Z)V

    invoke-virtual {v1, v2}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    :cond_1
    return-void
.end method

.method public final onReadyForSpeech(Landroid/os/Bundle;)V
    .locals 0

    return-void
.end method

.method public final onResults(Landroid/os/Bundle;)V
    .locals 3

    iget-object v0, p0, Lcom/meridian/shell/k;->a:Lcom/meridian/shell/MainActivity;

    const/4 v1, 0x0

    iput-boolean v1, v0, Lcom/meridian/shell/MainActivity;->t:Z

    if-nez p1, :cond_0

    const/4 p1, 0x0

    goto :goto_0

    :cond_0
    const-string v2, "results_recognition"

    invoke-virtual {p1, v2}, Landroid/os/Bundle;->getStringArrayList(Ljava/lang/String;)Ljava/util/ArrayList;

    move-result-object p1

    :goto_0
    if-eqz p1, :cond_1

    invoke-virtual {p1}, Ljava/util/ArrayList;->isEmpty()Z

    move-result v2

    if-nez v2, :cond_1

    invoke-virtual {p1, v1}, Ljava/util/ArrayList;->get(I)Ljava/lang/Object;

    move-result-object p1

    check-cast p1, Ljava/lang/String;

    invoke-static {p1}, Lcom/meridian/shell/MainActivity;->z(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    new-instance v1, Lcom/meridian/shell/n;

    const/4 v2, 0x1

    invoke-direct {v1, v0, p1, v2}, Lcom/meridian/shell/n;-><init>(Lcom/meridian/shell/MainActivity;Ljava/lang/String;Z)V

    invoke-virtual {v0, v1}, Landroid/app/Activity;->runOnUiThread(Ljava/lang/Runnable;)V

    :cond_1
    iget-boolean p1, v0, Lcom/meridian/shell/MainActivity;->u:Z

    if-eqz p1, :cond_2

    iget-boolean p1, v0, Lcom/meridian/shell/MainActivity;->s:Z

    if-eqz p1, :cond_2

    invoke-virtual {v0}, Lcom/meridian/shell/MainActivity;->J()V

    :cond_2
    return-void
.end method

.method public final onRmsChanged(F)V
    .locals 0

    return-void
.end method
