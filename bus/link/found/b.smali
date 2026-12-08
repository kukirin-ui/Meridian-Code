# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/b.smali, whole file (lines 1-135)
.class public final synthetic Lcom/meridian/shell/b;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Ljava/lang/Runnable;


# instance fields
.field public final synthetic a:I

.field public final synthetic b:Ljava/lang/Object;


# direct methods
.method public synthetic constructor <init>(Ljava/lang/Object;I)V
    .locals 0

    iput p2, p0, Lcom/meridian/shell/b;->a:I

    iput-object p1, p0, Lcom/meridian/shell/b;->b:Ljava/lang/Object;

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method


# virtual methods
.method public final run()V
    .locals 5

    const/high16 v0, 0x10000000

    iget-object v1, p0, Lcom/meridian/shell/b;->b:Ljava/lang/Object;

    iget v2, p0, Lcom/meridian/shell/b;->a:I

    packed-switch v2, :pswitch_data_0

    check-cast v1, Lcom/meridian/shell/FamilyPrefs$Link;

    invoke-static {v1}, Lcom/meridian/shell/FamilyPrefs$Link;->a(Lcom/meridian/shell/FamilyPrefs$Link;)V

    return-void

    :pswitch_0
    check-cast v1, Lcom/meridian/shell/c;

    iget-object v1, v1, Lcom/meridian/shell/c;->a:Lcom/meridian/shell/MainActivity;

    sget-object v2, Lcom/meridian/shell/d;->a:Landroid/net/Uri;

    :try_start_0
    new-instance v2, Landroid/content/Intent;

    const-string v3, "android.intent.action.VIEW_DOWNLOADS"

    invoke-direct {v2, v3}, Landroid/content/Intent;-><init>(Ljava/lang/String;)V

    invoke-virtual {v2, v0}, Landroid/content/Intent;->addFlags(I)Landroid/content/Intent;

    move-result-object v0

    invoke-virtual {v1, v0}, Landroid/app/Activity;->startActivity(Landroid/content/Intent;)V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    :catch_0
    return-void

    :pswitch_1
    check-cast v1, Lcom/meridian/shell/c;

    iget-object v1, v1, Lcom/meridian/shell/c;->a:Lcom/meridian/shell/MainActivity;

    sget-object v2, Lcom/meridian/shell/d;->a:Landroid/net/Uri;

    const-string v2, "com.meridian.core"

    :try_start_1
    new-instance v3, Landroid/content/Intent;

    const-string v4, "com.meridian.core.ACTION_OPEN_PAIRING"

    invoke-direct {v3, v4}, Landroid/content/Intent;-><init>(Ljava/lang/String;)V

    invoke-virtual {v3, v2}, Landroid/content/Intent;->setPackage(Ljava/lang/String;)Landroid/content/Intent;

    move-result-object v3

    invoke-virtual {v3, v0}, Landroid/content/Intent;->addFlags(I)Landroid/content/Intent;

    move-result-object v3

    invoke-virtual {v1, v3}, Landroid/app/Activity;->startActivity(Landroid/content/Intent;)V
    :try_end_1
    .catch Ljava/lang/Exception; {:try_start_1 .. :try_end_1} :catch_1

    goto :goto_0

    :catch_1
    :try_start_2
    invoke-virtual {v1}, Landroid/content/Context;->getPackageManager()Landroid/content/pm/PackageManager;

    move-result-object v3

    invoke-virtual {v3, v2}, Landroid/content/pm/PackageManager;->getLaunchIntentForPackage(Ljava/lang/String;)Landroid/content/Intent;

    move-result-object v2

    if-nez v2, :cond_0

    goto :goto_0

    :cond_0
    invoke-virtual {v2, v0}, Landroid/content/Intent;->addFlags(I)Landroid/content/Intent;

    move-result-object v0

    invoke-virtual {v1, v0}, Landroid/app/Activity;->startActivity(Landroid/content/Intent;)V
    :try_end_2
    .catch Ljava/lang/Exception; {:try_start_2 .. :try_end_2} :catch_2

    :catch_2
    :goto_0
    return-void

    :pswitch_data_0
    .packed-switch 0x0
        :pswitch_1
        :pswitch_0
    .end packed-switch
.end method
