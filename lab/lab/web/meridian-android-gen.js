/* meridian-android-gen.js: Labs' Android generator, repairer and builder (window.MeridianAndroidGen).
   The Fixer's way, for Android: practice cases with 1, 2 or 3 faults at four levels; components you describe; your own
   Android files pasted or picked from the sandbox; several at once; a pause and a number of cycles (the Android Auto feed
   for cases). What it writes is how real phones are built:
     a HAL stack     AIDL HAL in AOSP's shape: Android.bp (cc_binary, vendor, relative_install_path hw, init_rc,
                     vintf_fragments), its init .rc service (class hal, its user and groups, lazy when asked), its VINTF
                     fragment (<hal format="aidl">, $package.$type/$instance), its SELinux domain (hal_<x>_default with
                     hal_server_domain and init_daemon_domain), its file_contexts label, and main.cpp registering the
                     service with AServiceManager_addService
     a driver stack  a Linux driver (I2C IIO sensor, platform GPIO/regulator, input force-feedback haptics, LED class) with
                     its of_device_id table, MODULE_DEVICE_TABLE and MODULE_LICENSE, its Kbuild line, Kconfig entry and
                     defconfig fragment, and the device tree node that binds it (same compatible, its regulator, interrupt)
   Checks: Android Lab's parsers and cross-file checks (MeridianAndroidEng.check), two of Labs' own (a kernel driver's
   required parts; a device tree node's compatible against the drivers in the case) and the real dtc when Termux has it.
   Repair, cheapest first: (1) the repair ladder, rules that read each finding and change only that place, ranked by what
   passed before on this phone; (2) the Fixer (MeridianAndroidEng's loop with MeridianDiag.fixCase), when model seats are
   up. A practice case's answer key never reaches the repair; it only decides the verdict: no errors left, the facts of
   every file equal to the clean case's (the same services, HALs, types, labels, nodes, symbols; the same tokens for C),
   and dtc compiles the device tree when it is installed. Only then is it "fixed", stored as a card in Core's library
   (knowledge.keep, a checked fix) so the knowledge is shared, and counted for the ladder's ranking. */
(function (W) {
  "use strict";
  var D = W.document, KEY = "m-agen", STATKEY = "m-agen-stats";
  function E(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return D.getElementById(id); }
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function say(m) { try { MeridianPage.need("app.toast")(m); } catch (e) { } }
  function now() { return Date.now(); }
  function lines(t) { return String(t == null ? "" : t).replace(/\r\n?/g, "\n").split("\n"); }
  function pick(a, r) { return a[Math.floor(r() * a.length) % a.length]; }
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s % 100000) / 100000; }; }
  function lev(a, b) { a = String(a); b = String(b); var m = a.length, n = b.length, d = [], i, j; for (i = 0; i <= m; i++) { d[i] = [i]; } for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
  function nearest(word, list, max) { var best = "", bd = 99; list.forEach(function (x) { var d = lev(word, x); if (d < bd) { bd = d; best = x; } }); return bd <= (max || 2) ? best : ""; }

  /* ================= the catalogue: what real phones run ================= */
  /* HAL: AIDL package, interface, instance, the example's version, the binary, the domain, the user and groups AOSP's
     default services run as. The version is the example's: match it to the target's compatibility matrix. */
  var HALS = {
    vibrator: { pkg: "android.hardware.vibrator", itf: "IVibrator", ver: 2, short: "vibrator", user: "system", group: "system", cls: "Vibrator" },
    light: { pkg: "android.hardware.light", itf: "ILights", ver: 2, short: "light", user: "system", group: "system", cls: "Lights" },
    power: { pkg: "android.hardware.power", itf: "IPower", ver: 5, short: "power", user: "system", group: "system", cls: "Power" },
    thermal: { pkg: "android.hardware.thermal", itf: "IThermal", ver: 2, short: "thermal", user: "system", group: "system", cls: "Thermal" },
    health: { pkg: "android.hardware.health", itf: "IHealth", ver: 3, short: "health", user: "system", group: "system", cls: "Health", caps: "WAKE_ALARM BLOCK_SUSPEND" },
    usb: { pkg: "android.hardware.usb", itf: "IUsb", ver: 3, short: "usb", user: "system", group: "system shell mtp", cls: "Usb" },
    sensors: { pkg: "android.hardware.sensors", itf: "ISensors", ver: 2, short: "sensors", user: "system", group: "system input wakelock uhid", cls: "Sensors" },
    "camera.provider": { pkg: "android.hardware.camera.provider", itf: "ICameraProvider", ver: 3, short: "camera", user: "cameraserver", group: "audio camera input drmrpc", cls: "CameraProvider", inst: "internal/0" },
    "audio.core": { pkg: "android.hardware.audio.core", itf: "IModule", ver: 2, short: "audio", user: "audioserver", group: "audio camera drmrpc inet media mediadrm net_bt net_bt_admin net_bw_acct wakelock", cls: "Module" },
    gnss: { pkg: "android.hardware.gnss", itf: "IGnss", ver: 4, short: "gnss", user: "gps", group: "system gps radio", cls: "Gnss" },
    nfc: { pkg: "android.hardware.nfc", itf: "INfc", ver: 1, short: "nfc", user: "nfc", group: "nfc", cls: "Nfc" },
    bluetooth: { pkg: "android.hardware.bluetooth", itf: "IBluetoothHci", ver: 1, short: "bluetooth", user: "bluetooth", group: "bluetooth net_admin", cls: "BluetoothHci" }
  };
  /* drivers: the kernel subsystem, the probe's shape, the device tree node's bus and address */
  var DRIVERS = {
    "drv-i2c-iio": { name: "I2C ambient light sensor (IIO)", bus: "i2c", sub: "iio", dep: "I2C && IIO" },
    "drv-platform": { name: "Platform device with a GPIO and a regulator", bus: "platform", sub: "misc", dep: "OF && GPIOLIB && REGULATOR" },
    "drv-haptics": { name: "Haptics motor (input force feedback)", bus: "platform", sub: "input", dep: "INPUT && OF && GPIOLIB" },
    "drv-leds": { name: "Notification LED (LED class)", bus: "platform", sub: "leds", dep: "LEDS_CLASS && OF && GPIOLIB" }
  };
  var COMPONENTS = [
    { id: "hal", group: "HAL stacks", items: Object.keys(HALS).map(function (k) { return { id: "hal:" + k, name: k.replace(".", " ") }; }) },
    { id: "drv", group: "Kernel drivers", items: Object.keys(DRIVERS).map(function (k) { return { id: k, name: DRIVERS[k].name.replace(/ \(.*\)$/, "") }; }) },
    { id: "cfg", group: "Single parts", items: [{ id: "rc-service", name: "init service" }, { id: "vintf", name: "VINTF fragment" }, { id: "sepolicy", name: "SELinux domain" }, { id: "bp-module", name: "Android.bp module" }, { id: "dt-node", name: "Device tree node" }, { id: "kconfig", name: "Kconfig + defconfig" }] }
  ];

  /* ================= writers: clean files ================= */
  function bin(h, tag) { return h.pkg + "-service." + tag; }
  function halFiles(key, o) {
    var h = HALS[key], tag = o.tag || "meridian", b = bin(h, tag), inst = h.inst || "default", dom = "hal_" + h.short + "_default", exe = dom + "_exec", dir = "hardware/meridian/" + h.short + "/";
    var rc = "service vendor." + h.short + "-" + tag + " /vendor/bin/hw/" + b + "\n    class hal\n    user " + h.user + "\n    group " + h.group + "\n" + (h.caps ? "    capabilities " + h.caps + "\n" : "")
      + (o.lazy ? "    interface aidl " + h.pkg + "." + h.itf + "/" + inst + "\n    oneshot\n    disabled\n" : "");
    var xml = '<manifest version="1.0" type="device">\n    <hal format="aidl">\n        <name>' + h.pkg + '</name>\n        <version>' + h.ver + '</version>\n        <fqname>' + h.itf + "/" + inst + '</fqname>\n    </hal>\n</manifest>\n';
    var bp = 'cc_binary {\n    name: "' + b + '",\n    relative_install_path: "hw",\n    init_rc: ["' + b + '.rc"],\n    vintf_fragments: ["' + b + '.xml"],\n    vendor: true,\n    srcs: ["main.cpp"],\n    shared_libs: [\n        "libbase",\n        "libbinder_ndk",\n        "liblog",\n        "' + h.pkg + "-V" + h.ver + '-ndk",\n    ],\n}\n';
    var te = "type " + dom + ", domain;\ntype " + exe + ", exec_type, vendor_file_type, file_type;\n\nhal_server_domain(" + dom + ", hal_" + h.short + ")\ninit_daemon_domain(" + dom + ")\n\nallow " + dom + " sysfs:file { read open getattr };\n";
    var fc = "/vendor/bin/hw/" + b.replace(/\./g, "\\.") + "    u:object_r:" + exe + ":s0\n";
    var cpp = '#include "' + h.cls + '.h"\n\n#include <android-base/logging.h>\n#include <android/binder_manager.h>\n#include <android/binder_process.h>\n\nusing aidl::' + h.pkg.replace(/\./g, "::") + "::" + h.cls + ";\n\nint main() {\n    ABinderProcess_setThreadPoolMaxThreadCount(0);\n    std::shared_ptr<" + h.cls + "> hal = ndk::SharedRefBase::make<" + h.cls + ">();\n    const std::string instance = std::string() + " + h.cls + '::descriptor + "/' + inst + '";\n    binder_status_t status = AServiceManager_addService(hal->asBinder().get(), instance.c_str());\n    CHECK_EQ(status, STATUS_OK);\n    ABinderProcess_joinThreadPool();\n    return EXIT_FAILURE;  // should not be reached\n}\n';
    return [{ path: dir + b + ".rc", text: rc, part: "rc" }, { path: dir + b + ".xml", text: xml, part: "vintf" }, { path: dir + "Android.bp", text: bp, part: "bp" },
      { path: "sepolicy/vendor/" + dom + ".te", text: te, part: "te" }, { path: "sepolicy/vendor/file_contexts", text: fc, part: "contexts" }, { path: dir + "main.cpp", text: cpp, part: "cpp" }];
  }
  function drvFiles(key, o) {
    var d = DRIVERS[key], n = o.name || ("meridian_" + key.replace(/^drv-/, "").replace(/-/g, "_")), N = n.toUpperCase(), compat = "meridian," + n.replace(/^meridian_/, "").replace(/_/g, "-"), addr = o.addr || "39";
    var head = "// SPDX-License-Identifier: GPL-2.0-only\n/*\n * " + d.name + " for Meridian Labs.\n */\n\n";
    var c, dtnode;
    if (d.bus === "i2c") {
      c = head + "#include <linux/i2c.h>\n#include <linux/iio/iio.h>\n#include <linux/module.h>\n#include <linux/mod_devicetable.h>\n#include <linux/regulator/consumer.h>\n\n"
        + "struct " + n + " {\n\tstruct i2c_client *client;\n\tstruct regulator *vdd;\n};\n\n"
        + "static const struct iio_chan_spec " + n + "_channels[] = {\n\t{\n\t\t.type = IIO_LIGHT,\n\t\t.info_mask_separate = BIT(IIO_CHAN_INFO_PROCESSED),\n\t},\n};\n\n"
        + "static int " + n + "_read_raw(struct iio_dev *indio_dev, struct iio_chan_spec const *chan,\n\t\t\tint *val, int *val2, long mask)\n{\n\tstruct " + n + " *data = iio_priv(indio_dev);\n\tint ret;\n\n\tif (mask != IIO_CHAN_INFO_PROCESSED)\n\t\treturn -EINVAL;\n\tret = i2c_smbus_read_word_data(data->client, 0x04);\n\tif (ret < 0)\n\t\treturn ret;\n\t*val = ret;\n\treturn IIO_VAL_INT;\n}\n\n"
        + "static const struct iio_info " + n + "_info = {\n\t.read_raw = " + n + "_read_raw,\n};\n\n"
        + "static int " + n + "_probe(struct i2c_client *client)\n{\n\tstruct iio_dev *indio_dev;\n\tstruct " + n + " *data;\n\tint ret;\n\n\tindio_dev = devm_iio_device_alloc(&client->dev, sizeof(*data));\n\tif (!indio_dev)\n\t\treturn -ENOMEM;\n\tdata = iio_priv(indio_dev);\n\tdata->client = client;\n\tdata->vdd = devm_regulator_get(&client->dev, \"vdd\");\n\tif (IS_ERR(data->vdd))\n\t\treturn PTR_ERR(data->vdd);\n\tret = regulator_enable(data->vdd);\n\tif (ret)\n\t\treturn ret;\n\n\tindio_dev->name = \"" + n + "\";\n\tindio_dev->info = &" + n + "_info;\n\tindio_dev->channels = " + n + "_channels;\n\tindio_dev->num_channels = ARRAY_SIZE(" + n + "_channels);\n\tindio_dev->modes = INDIO_DIRECT_MODE;\n\treturn devm_iio_device_register(&client->dev, indio_dev);\n}\n\n"
        + "static const struct of_device_id " + n + "_of_match[] = {\n\t{ .compatible = \"" + compat + "\" },\n\t{ }\n};\nMODULE_DEVICE_TABLE(of, " + n + "_of_match);\n\n"
        + "static const struct i2c_device_id " + n + "_id[] = {\n\t{ \"" + n + "\" },\n\t{ }\n};\nMODULE_DEVICE_TABLE(i2c, " + n + "_id);\n\n"
        + "static struct i2c_driver " + n + "_driver = {\n\t.driver = {\n\t\t.name = \"" + n + "\",\n\t\t.of_match_table = " + n + "_of_match,\n\t},\n\t.probe = " + n + "_probe,\n\t.id_table = " + n + "_id,\n};\nmodule_i2c_driver(" + n + "_driver);\n\n"
        + "MODULE_DESCRIPTION(\"" + d.name + "\");\nMODULE_LICENSE(\"GPL\");\n";
      dtnode = "\t\t\tals@" + addr + " {\n\t\t\t\tcompatible = \"" + compat + "\";\n\t\t\t\treg = <0x" + addr + ">;\n\t\t\t\tvdd-supply = <&vreg_sensor>;\n\t\t\t\tinterrupt-parent = <&tlmm>;\n\t\t\t\tinterrupts = <42 2>;\n\t\t\t};\n";
    } else {
      var body = key === "drv-haptics"
        ? "static int " + n + "_play(struct input_dev *dev, void *data, struct ff_effect *effect)\n{\n\tstruct " + n + " *priv = input_get_drvdata(dev);\n\n\tgpiod_set_value(priv->gpio, effect->u.rumble.strong_magnitude ? 1 : 0);\n\treturn 0;\n}\n\n"
        : key === "drv-leds" ? "static int " + n + "_set(struct led_classdev *cdev, enum led_brightness value)\n{\n\tstruct " + n + " *priv = container_of(cdev, struct " + n + ", cdev);\n\n\tgpiod_set_value_cansleep(priv->gpio, value ? 1 : 0);\n\treturn 0;\n}\n\n" : "";
      var extra = key === "drv-haptics" ? "\tstruct input_dev *input;\n" : key === "drv-leds" ? "\tstruct led_classdev cdev;\n" : "";
      var probeTail = key === "drv-haptics"
        ? "\tpriv->input = devm_input_allocate_device(&pdev->dev);\n\tif (!priv->input)\n\t\treturn -ENOMEM;\n\tpriv->input->name = \"" + n + "\";\n\tinput_set_drvdata(priv->input, priv);\n\tinput_set_capability(priv->input, EV_FF, FF_RUMBLE);\n\tret = input_ff_create_memless(priv->input, NULL, " + n + "_play);\n\tif (ret)\n\t\treturn ret;\n\treturn input_register_device(priv->input);\n"
        : key === "drv-leds" ? "\tpriv->cdev.name = \"" + n + "\";\n\tpriv->cdev.max_brightness = 1;\n\tpriv->cdev.brightness_set_blocking = " + n + "_set;\n\treturn devm_led_classdev_register(&pdev->dev, &priv->cdev);\n"
        : "\tplatform_set_drvdata(pdev, priv);\n\treturn 0;\n";
      c = head + "#include <linux/gpio/consumer.h>\n" + (key === "drv-haptics" ? "#include <linux/input.h>\n" : key === "drv-leds" ? "#include <linux/leds.h>\n" : "") + "#include <linux/module.h>\n#include <linux/mod_devicetable.h>\n#include <linux/platform_device.h>\n#include <linux/regulator/consumer.h>\n\n"
        + "struct " + n + " {\n\tstruct gpio_desc *gpio;\n\tstruct regulator *vdd;\n" + extra + "};\n\n" + body
        + "static int " + n + "_probe(struct platform_device *pdev)\n{\n\tstruct " + n + " *priv;\n\tint ret;\n\n\tpriv = devm_kzalloc(&pdev->dev, sizeof(*priv), GFP_KERNEL);\n\tif (!priv)\n\t\treturn -ENOMEM;\n\tpriv->gpio = devm_gpiod_get(&pdev->dev, \"enable\", GPIOD_OUT_LOW);\n\tif (IS_ERR(priv->gpio))\n\t\treturn PTR_ERR(priv->gpio);\n\tpriv->vdd = devm_regulator_get(&pdev->dev, \"vdd\");\n\tif (IS_ERR(priv->vdd))\n\t\treturn PTR_ERR(priv->vdd);\n\tret = regulator_enable(priv->vdd);\n\tif (ret)\n\t\treturn ret;\n" + probeTail + "}\n\n"
        + "static const struct of_device_id " + n + "_of_match[] = {\n\t{ .compatible = \"" + compat + "\" },\n\t{ }\n};\nMODULE_DEVICE_TABLE(of, " + n + "_of_match);\n\n"
        + "static struct platform_driver " + n + "_driver = {\n\t.probe = " + n + "_probe,\n\t.driver = {\n\t\t.name = \"" + n + "\",\n\t\t.of_match_table = " + n + "_of_match,\n\t},\n};\nmodule_platform_driver(" + n + "_driver);\n\n"
        + "MODULE_DESCRIPTION(\"" + d.name + "\");\nMODULE_LICENSE(\"GPL\");\n";
      dtnode = null;
    }
    var kbuild = "obj-$(CONFIG_" + N + ") += " + n + ".o\n";
    var kconfig = "config " + N + "\n\ttristate \"" + d.name + "\"\n\tdepends on " + d.dep + "\n\thelp\n\t  Say M here to build the " + d.name.toLowerCase() + " driver as a module\n\t  called " + n + ".\n";
    var frag = "CONFIG_" + N + "=m\n";
    var dts = dtsFile(compat, n, dtnode);
    return [{ path: "drivers/meridian/" + n + ".c", text: c, part: "c" }, { path: "drivers/meridian/Kbuild", text: kbuild, part: "kbuild" }, { path: "drivers/meridian/Kconfig", text: kconfig, part: "kconfig" },
      { path: "arch/arm64/configs/meridian.fragment", text: frag, part: "defconfig" }, { path: "arch/arm64/boot/dts/meridian/labs-board.dts", text: dts, part: "dts" }];
  }
  function dtsFile(compat, n, i2cnode) {
    return "/dts-v1/;\n\n/ {\n\tmodel = \"Meridian Labs board\";\n\tcompatible = \"meridian,labs-board\";\n\t#address-cells = <2>;\n\t#size-cells = <2>;\n\n"
      + "\tvreg_sensor: regulator-sensor {\n\t\tcompatible = \"regulator-fixed\";\n\t\tregulator-name = \"vreg_sensor\";\n\t\tregulator-min-microvolt = <1800000>;\n\t\tregulator-max-microvolt = <1800000>;\n\t};\n\n"
      + "\tsoc@0 {\n\t\tcompatible = \"simple-bus\";\n\t\t#address-cells = <1>;\n\t\t#size-cells = <1>;\n\t\tranges = <0 0 0 0xffffffff>;\n\n"
      + "\t\ttlmm: pinctrl@f100000 {\n\t\t\tcompatible = \"meridian,labs-tlmm\";\n\t\t\treg = <0xf100000 0x300000>;\n\t\t\tgpio-controller;\n\t\t\t#gpio-cells = <2>;\n\t\t\tinterrupt-controller;\n\t\t\t#interrupt-cells = <2>;\n\t\t};\n\n"
      + "\t\ti2c@a94000 {\n\t\t\tcompatible = \"meridian,labs-i2c\";\n\t\t\treg = <0xa94000 0x4000>;\n\t\t\t#address-cells = <1>;\n\t\t\t#size-cells = <0>;\n\t\t\tstatus = \"okay\";\n" + (i2cnode ? "\n" + i2cnode : "") + "\t\t};\n\t};\n"
      + (i2cnode ? "" : "\n\t" + n.replace(/_/g, "-") + " {\n\t\tcompatible = \"" + compat + "\";\n\t\tenable-gpios = <&tlmm 23 0>;\n\t\tvdd-supply = <&vreg_sensor>;\n\t};\n") + "};\n";
  }
  /* one case's files for a component and a number of files: the level decides how much of the stack */
  function filesFor(comp, nfiles, r) {
    var all, keep;
    if (/^hal:/.test(comp)) { all = halFiles(comp.slice(4), { lazy: r() < 0.3 }); keep = nfiles <= 1 ? [pick(["rc", "vintf", "contexts"], r)] : nfiles === 2 ? ["rc", "vintf"] : nfiles <= 4 ? ["rc", "vintf", "bp", "te"] : nfiles === 5 ? ["rc", "vintf", "bp", "te", "contexts"] : ["rc", "vintf", "bp", "te", "contexts", "cpp"]; }
    else if (DRIVERS[comp]) { all = drvFiles(comp, {}); keep = nfiles <= 1 ? [pick(["c", "dts"], r)] : nfiles === 2 ? ["c", "dts"] : nfiles <= 4 ? ["c", "kconfig", "kbuild", "dts"] : ["c", "kconfig", "kbuild", "defconfig", "dts"]; }
    else {
      var hk = pick(Object.keys(HALS), r), dk = pick(Object.keys(DRIVERS), r);
      if (comp === "rc-service") { all = halFiles(hk, { lazy: r() < 0.5 }); keep = ["rc"]; }
      else if (comp === "vintf") { all = halFiles(hk, {}); keep = ["vintf"]; }
      else if (comp === "sepolicy") { all = halFiles(hk, {}); keep = nfiles > 1 ? ["te", "contexts"] : ["te"]; }
      else if (comp === "bp-module") { all = halFiles(hk, {}); keep = nfiles > 1 ? ["bp", "rc", "vintf"] : ["bp"]; }
      else if (comp === "dt-node") { all = drvFiles(dk, {}); keep = nfiles > 1 ? ["dts", "c"] : ["dts"]; }
      else { all = drvFiles(dk, {}); keep = ["kconfig", "defconfig"]; }
    }
    return all.filter(function (f) { return keep.indexOf(f.part) >= 0; }).map(function (f) { return { path: f.path, text: f.text, part: f.part }; });
  }

  /* ================= Labs' own checks (beside Android Lab's) ================= */
  function kmodCheck(f) {
    var t = f.text, out = [];
    if (!/\.c$/.test(f.path) || !/#include <linux\/module\.h>/.test(t)) return out;
    if (!/MODULE_LICENSE\s*\(/.test(t)) out.push({ file: f.path, line: lines(t).length, level: "error", rule: "kmod-license", msg: "no MODULE_LICENSE: the module taints the kernel and cannot use GPL-only symbols (modpost refuses them)" });
    var tab = /static const struct of_device_id (\w+)\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(t);
    if (tab && !/\{\s*\}\s*,?\s*$/.test(tab[2].trim())) out.push({ file: f.path, line: lineOf(t, tab.index), level: "error", rule: "kmod-sentinel", msg: tab[1] + " has no { } sentinel at its end: of_match walks past the table" });
    if (tab && !new RegExp("MODULE_DEVICE_TABLE\\(of,\\s*" + tab[1] + "\\)").test(t)) out.push({ file: f.path, line: lineOf(t, tab.index), level: "error", rule: "kmod-devtable", msg: "no MODULE_DEVICE_TABLE(of, " + tab[1] + "): the module is not loaded automatically for its device tree node" });
    if (!/module_(platform|i2c|spi)_driver\s*\(|module_init\s*\(/.test(t)) out.push({ file: f.path, line: lines(t).length, level: "error", rule: "kmod-register", msg: "the driver is never registered (module_platform_driver, module_i2c_driver or module_init)" });
    return out;
  }
  function lineOf(t, i) { return t.slice(0, i).split("\n").length; }
  function compatCheck(files) {
    var drv = {}, out = [];
    files.forEach(function (f) { if (/\.c$/.test(f.path)) (f.text.match(/\.compatible\s*=\s*"([^"]+)"/g) || []).forEach(function (m) { drv[m.replace(/^[^"]*"([^"]+)".*/, "$1")] = f.path; }); });
    if (!Object.keys(drv).length) return out;
    files.forEach(function (f) { if (!/\.dtsi?$/.test(f.path)) return; lines(f.text).forEach(function (l, i) { var m = /compatible\s*=\s*"(meridian,[^"]+)"/.exec(l); if (m && !/labs-(board|tlmm|i2c)$/.test(m[1]) && !drv[m[1]]) out.push({ file: f.path, line: i + 1, level: "error", rule: "dt-compatible", msg: "compatible \"" + m[1] + "\" has no driver in the case; the drivers match " + Object.keys(drv).map(function (k) { return "\"" + k + "\""; }).join(", ") }); }); });
    return out;
  }
  function checkAll(files) {
    var A = W.MeridianAndroidEng, res = { errors: 0, findings: [], facts: {}, ok: true, why: "" };
    var mine = [].concat.apply([], files.map(kmodCheck)).concat(compatCheck(files));
    if (A && A.check) {
      var c = A.check(files.map(function (f) { return { path: f.path, text: f.text }; }));
      if (!c.ok) { res.ok = false; res.why = c.why; }
      else { c.files.forEach(function (e) { res.facts[e.path] = e.facts; e.findings.forEach(function (x) { res.findings.push(x); }); }); (c.cross || []).forEach(function (x) { res.findings.push(x); }); }
    } else { res.ok = false; res.why = "Android Lab's engineering layer is not loaded."; }
    mine.forEach(function (x) { res.findings.push(x); });
    res.errors = res.findings.filter(function (x) { return x.level === "error"; }).length;
    return res;
  }
  /* what a file means, for the answer key: the parsers' facts, or the tokens of C */
  function meaning(files, chk) {
    var o = {};
    files.forEach(function (f) { var k = f.path;
      if (/\.(c|cpp|h)$/.test(k)) o[k] = f.text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").replace(/\s+/g, " ").replace(/ ?([{}();,=*&<>\[\]]) ?/g, "$1").trim();
      else if (/Kbuild$|\.fragment$/.test(k)) o[k] = f.text.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).join("\n");
      else o[k] = JSON.stringify(chk.facts[k] || null);
      if (/\.dtsi?$/.test(k)) o[k] += "|" + f.text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").replace(/\s+/g, "");
    });
    return o;
  }

  /* ================= faults (what a practice case breaks) ================= */
  function mutate(text, re, fn) { var ls = lines(text), idx = []; ls.forEach(function (l, i) { if (re.test(l)) idx.push(i); }); if (!idx.length) return null; return { ls: ls, idx: idx, apply: function (i, nl) { ls[i] = nl; return ls.join("\n"); } }; }
  var FAULTS = {
    rc: [
      function (t, r) { var m = mutate(t, /^\s+(class|user|group|oneshot|disabled)\b/); if (!m) return null; var i = pick(m.idx, r), w = m.ls[i].trim().split(/\s+/)[0], bad = { class: "clas", user: "usr", group: "grop", oneshot: "oneshoot", disabled: "disable" }[w]; return { text: m.apply(i, m.ls[i].replace(w, bad)), what: "init option '" + w + "' misspelled" }; },
      function (t) { var m = mutate(t, /^service \S+ \/\S+/); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace(/ \/(\S+)/, " $1")), what: "service path not absolute" }; },
      function (t) { var m = mutate(t, /^\s+user \S+/); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace(/user \S+.*/, "user")), what: "user without a value" }; }
    ],
    vintf: [
      function (t) { if (t.indexOf('format="aidl"') < 0) return null; return { text: t.replace('format="aidl"', 'format="aidI"'), what: "HAL format misspelled" }; },
      function (t) { if (t.indexOf('type="device"') < 0) return null; return { text: t.replace('type="device"', 'type="devices"'), what: "manifest type misspelled" }; },
      function (t) { if (!/<manifest version="[^"]+" /.test(t)) return null; return { text: t.replace(/<manifest version="[^"]+" /, "<manifest "), what: "manifest version missing" }; }
    ],
    bp: [
      function (t, r) { var m = mutate(t, /^\s+\w+: .*,$/); if (!m) return null; var i = pick(m.idx.filter(function (x) { return !/^\s+\w+: \[$/.test(m.ls[x]); }), r); if (i == null) return null; return { text: m.apply(i, m.ls[i].replace(/,$/, "")), what: "a comma missing after a property" }; },
      function (t) { var m = mutate(t, /^\s+vendor: true,$/); if (!m) return null; m.ls.splice(m.idx[0], 0, m.ls[m.idx[0]]); return { text: m.ls.join("\n"), what: "a property written twice" }; }
    ],
    te: [
      function (t) { var m = mutate(t, /^type \w+, .*;$/); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace(/;$/, "")), what: "a ';' missing after a type declaration" }; },
      function (t) { var m = mutate(t, /^allow \S+ \S+:\S+ /); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace(/ (\S+):(\S+) /, " $1 $2 ")), what: "target and class not joined by ':'" }; }
    ],
    contexts: [
      function (t) { var m = mutate(t, /:s0$/); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace(/:s0$/, "")), what: "a file label without its level (:s0)" }; }
    ],
    dts: [
      function (t, r) { var m = mutate(t, /^\t+[\w,#-]+ = .*;$/); if (!m) return null; var i = pick(m.idx, r); return { text: m.apply(i, m.ls[i].replace(/;$/, "")), what: "a ';' missing after a property" }; },
      function (t) { var m = mutate(t, /<&vreg_sensor>/); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace("&vreg_sensor", "&vreg_senser")), what: "a reference to a label that does not exist" }; },
      function (t, r, files) { if (!files || !files.some(function (f) { return /\.c$/.test(f.path); })) return null; var m = mutate(t, /compatible = "meridian,(?!labs-)[^"]+"/); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace(/"meridian,([^"]+)"/, function (a, b) { return '"meridian,' + b.replace(/-/g, "_") + '"'; })), what: "the node's compatible does not match the driver" }; }
    ],
    kconfig: [
      function (t) { if (t.indexOf("\ttristate") < 0) return null; return { text: t.replace("\ttristate", "\ttristat"), what: "Kconfig keyword misspelled" }; }
    ],
    defconfig: [
      function (t) { var m = mutate(t, /=m$/); if (!m) return null; return { text: m.apply(m.idx[0], m.ls[m.idx[0]].replace(/=m$/, "=module")), what: "a config value that is not y, m or n" }; }
    ],
    c: [
      function (t) { if (!/MODULE_LICENSE\("GPL"\);\n/.test(t)) return null; return { text: t.replace(/MODULE_LICENSE\("GPL"\);\n/, ""), what: "MODULE_LICENSE missing" }; },
      function (t) { var re = /(_of_match\[\] = \{\n\t\{ \.compatible = "[^"]+" \},\n)\t\{ \}\n/; if (!re.test(t)) return null; return { text: t.replace(re, "$1"), what: "the of_device_id table has no sentinel" }; },
      function (t) { var re = /\n\treturn (IIO_VAL_INT|0|input_register_device\(priv->input\)|devm_led_classdev_register\(&pdev->dev, &priv->cdev\)|devm_iio_device_register\(&client->dev, indio_dev\));\n\}\n/; if (!re.test(t)) return null; return { text: t.replace(re, "\n\treturn $1;\n\n"), what: "a function's closing brace missing" }; },
      function (t) { var re = /MODULE_DESCRIPTION\("([^"]+)"\);/; if (!re.test(t)) return null; return { text: t.replace(re, 'MODULE_DESCRIPTION("$1);'), what: "a string not closed" }; }
    ],
    kbuild: [], cpp: [
      function (t) { var re = /\n    return EXIT_FAILURE;  \/\/ should not be reached\n\}\n/; if (!re.test(t)) return null; return { text: t.replace(re, "\n    return EXIT_FAILURE;  // should not be reached\n"), what: "main's closing brace missing" }; }
    ]
  };
  function inject(files, n, r) {
    var done = [], tries = 0;
    while (done.length < n && tries++ < 40) {
      var cand = files.filter(function (f) { return (FAULTS[f.part] || []).length; }); if (!cand.length) break;
      var f = pick(cand, r), fns = FAULTS[f.part], fn = pick(fns, r), out = fn(f.text, r, files);
      if (!out || out.text === f.text || done.some(function (d) { return d.path === f.path && d.what === out.what; })) continue;
      f.text = out.text; done.push({ path: f.path, what: out.what });
    }
    return done;
  }

  /* ================= the repair ladder: each finding, its own place ================= */
  var RC_OPTS = "capabilities class console critical disabled enter_namespace file gentle_kill group interface ioprio keycodes namespace oneshot onrestart oom_score_adjust override priority reboot_on_failure restart_period rlimit seclabel setenv shutdown sigstop socket stdio_to_kmsg task_profiles timeout_period updatable user writepid".split(" ");
  var KCONF = "config menuconfig choice endchoice comment menu endmenu if endif source mainmenu bool tristate string hex int def_bool def_tristate prompt default depends select imply visible range help option optional".split(" ");
  function setLine(f, n, fn) { var ls = lines(f.text); if (n < 1 || n > ls.length) return false; var nl = fn(ls[n - 1], ls, n - 1); if (nl == null || nl === ls[n - 1]) return false; ls[n - 1] = nl; f.text = ls.join("\n"); return true; }
  /* each rule: test(finding) and fix(file, finding, all files) -> true when it changed something */
  var RULES = [
    { id: "rc-option-spelling", test: function (x) { return x.rule === "rc-option" && /invalid service option '([^']+)'/.test(x.msg); },
      fix: function (f, x) { var bad = /'([^']+)'/.exec(x.msg)[1], good = nearest(bad, RC_OPTS, 2); return good && setLine(f, x.line, function (l) { return l.replace(new RegExp("^(\\s*)" + bad.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"), "$1" + good); }); } },
    { id: "rc-path-absolute", test: function (x) { return x.rule === "rc-service" && /must be absolute/.test(x.msg); },
      fix: function (f, x) { return setLine(f, x.line, function (l) { return l.replace(/^(service \S+ )(?!\/)(\S+)/, "$1/$2"); }); } },
    { id: "rc-user-from-hal", test: function (x) { return x.rule === "rc-option" && /^user needs a value/.test(x.msg); },
      fix: function (f, x) { var h = halOfPath(f.text), u = h ? h.user : "system"; return setLine(f, x.line, function (l) { return l.replace(/user\s*$/, "user " + u); }); } },
    { id: "vintf-format", test: function (x) { return x.rule === "vintf" && /hal format must be/.test(x.msg); },
      fix: function (f, x) { return setLine(f, x.line, function (l) { return l.replace(/format="([^"]*)"/, function (a, v) { return 'format="' + (nearest(v.toLowerCase(), ["aidl", "hidl", "native"], 2) || "aidl") + '"'; }); }); } },
    { id: "vintf-type", test: function (x) { return x.rule === "vintf" && /needs type=/.test(x.msg); },
      fix: function (f, x) { return setLine(f, x.line, function (l) { return /type="/.test(l) ? l.replace(/type="([^"]*)"/, function (a, v) { return 'type="' + (nearest(v, ["device", "framework"], 2) || "device") + '"'; }) : l.replace(/<(manifest|compatibility-matrix)\b/, '<$1 type="device"'); }); } },
    { id: "vintf-version", test: function (x) { return x.rule === "vintf" && /needs version=/.test(x.msg); },
      fix: function (f, x) { return setLine(f, x.line, function (l) { return l.replace(/<(manifest|compatibility-matrix)\b/, '<$1 version="1.0"'); }); } },
    { id: "bp-comma", test: function (x) { return x.rule === "bp-syntax" && /expected|missing|unexpected/i.test(x.msg); },
      fix: function (f, x) { var ls = lines(f.text), n = x.line - 1;
        for (var i = Math.min(n, ls.length - 1); i >= Math.max(0, n - 2); i--) { if (/^\s+\w+: .*[^,{\[(]$/.test(ls[i]) && /^\s+\w+:/.test(ls[i + 1] || "")) { ls[i] += ","; f.text = ls.join("\n"); return true; } if (/^\s+"[^"]*"$/.test(ls[i]) && /^\s+"/.test(ls[i + 1] || "")) { ls[i] += ","; f.text = ls.join("\n"); return true; } }
        return false; } },
    { id: "bp-duplicate", test: function (x) { return x.rule === "bp-duplicate-property"; },
      fix: function (f, x) { var ls = lines(f.text); if (!ls[x.line - 1]) return false; ls.splice(x.line - 1, 1); f.text = ls.join("\n"); return true; } },
    { id: "te-semicolon", test: function (x) { return x.rule === "te-syntax" && /';' is missing/.test(x.msg); },
      fix: function (f, x) { var ls = lines(f.text); for (var i = x.line - 1; i >= 0; i--) { if (/^type \w+, [^;]*$/.test(ls[i])) { ls[i] += ";"; f.text = ls.join("\n"); return true; } } return false; } },
    { id: "te-colon", test: function (x) { return x.rule === "te-syntax" && /<source> <target>:<class>/.test(x.msg); },
      fix: function (f, x) { return setLine(f, x.line, function (l) { return l.replace(/^(\w+ \S+) (\S+) (\w+) (\{|\w)/, "$1 $2:$3 $4"); }); } },
    { id: "contexts-level", test: function (x) { return x.rule === "contexts-label"; },
      fix: function (f, x) { return setLine(f, x.line, function (l) { return /u:object_r:\w+$/.test(l) ? l + ":s0" : null; }); } },
    { id: "dts-semicolon", test: function (x) { return (x.rule === "dts-syntax" || x.rule === "dtc") && /;|expected|syntax/i.test(x.msg); },
      fix: function (f, x) { var ls = lines(f.text); for (var i = Math.max(0, x.line - 3); i < Math.min(ls.length, x.line + 1); i++) { if (/^\t+[\w,#-]+ = [^;]*[">]$/.test(ls[i])) { ls[i] += ";"; f.text = ls.join("\n"); return true; } } return false; } },
    { id: "dts-label", test: function (x) { return x.rule === "dts-label" && /&(\w+) is not defined/.test(x.msg); },
      fix: function (f, x) { var bad = /&(\w+)/.exec(x.msg)[1], labels = (f.text.match(/^[^\S\n]*(\w+):/gm) || []).map(function (s) { return s.trim().replace(/:$/, ""); }), good = nearest(bad, labels, 2); return good && setLine(f, x.line, function (l) { return l.replace("&" + bad, "&" + good); }); } },
    { id: "dt-compatible", test: function (x) { return x.rule === "dt-compatible"; },
      fix: function (f, x) { var have = (x.msg.match(/"meridian,[^"]+"/g) || []).slice(1).map(function (s) { return s.replace(/"/g, ""); }), bad = /compatible "([^"]+)"/.exec(x.msg)[1], good = nearest(bad, have, 4); return good && setLine(f, x.line, function (l) { return l.replace(bad, good); }); } },
    { id: "kconfig-keyword", test: function (x) { return x.rule === "kconfig-syntax" && /unknown Kconfig keyword '([^']+)'/.test(x.msg); },
      fix: function (f, x) { var bad = /'([^']+)'/.exec(x.msg)[1], good = nearest(bad, KCONF, 2); return good && setLine(f, x.line, function (l) { return l.replace(bad, good); }); } },
    { id: "config-value", test: function (x) { return x.rule === "config-value"; },
      fix: function (f, x) { return setLine(f, x.line, function (l) { var v = (l.split("=")[1] || "").toLowerCase(); var nv = /^(mod|module|modular)$/.test(v) ? "m" : /^(yes|true|on|built-?in)$/.test(v) ? "y" : /^(no|false|off)$/.test(v) ? "n" : ""; return nv ? l.split("=")[0] + "=" + nv : null; }); } },
    { id: "kmod-license", test: function (x) { return x.rule === "kmod-license"; },
      fix: function (f) { f.text = f.text.replace(/\s*$/, "\n") + 'MODULE_LICENSE("GPL");\n'; return true; } },
    { id: "kmod-sentinel", test: function (x) { return x.rule === "kmod-sentinel"; },
      fix: function (f) { var t = f.text.replace(/(static const struct of_device_id \w+\[\]\s*=\s*\{[\s\S]*?)\n\};/, "$1\n\t{ }\n};"); if (t === f.text) return false; f.text = t; return true; } },
    { id: "kmod-devtable", test: function (x) { return x.rule === "kmod-devtable"; },
      fix: function (f) { var m = /static const struct of_device_id (\w+)\[\][\s\S]*?\n\};\n/.exec(f.text); if (!m) return false; f.text = f.text.replace(m[0], m[0] + "MODULE_DEVICE_TABLE(of, " + m[1] + ");\n"); return true; } },
    { id: "c-brace", test: function (x) { return x.rule === "lexical" && /'\{' opened here is never closed/.test(x.msg); },
      fix: function (f) { var ls = lines(f.text), depth = 0, open = -1;
        for (var i = 0; i < ls.length; i++) { var s = ls[i].replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/.*$/g, "");
          if (depth > 0 && /^(static |MODULE_|module_|struct |int |void |#)/.test(ls[i]) && open >= 0 && depth === 1) { var j = i; while (j > 0 && !ls[j - 1].trim()) j--; ls.splice(j, 0, "}"); f.text = ls.join("\n"); return true; }
          for (var k = 0; k < s.length; k++) { if (s[k] === "{") { if (depth === 0) open = i; depth++; } else if (s[k] === "}") depth--; } }
        if (depth > 0) { f.text = f.text.replace(/\s*$/, "\n}\n"); return true; } return false; } },
    { id: "c-string", test: function (x) { return x.rule === "lexical" && /string is never closed|string .* not closed|never closed/.test(x.msg) && /string/.test(x.msg); },
      fix: function (f, x) { return setLine(f, x.line, function (l) { return /\("[^"]*\);\s*$/.test(l) ? l.replace(/\);\s*$/, '");') : null; }); } }
  ];
  function halOfPath(text) { var m = /(?:^|\s)\/?vendor\/bin\/hw\/(android\.hardware\.[\w.]+)-service/m.exec(text); if (!m) return null; for (var k in HALS) if (HALS[k].pkg === m[1]) return HALS[k]; return null; }
  function loadStats() { try { return JSON.parse(W.localStorage.getItem(STATKEY) || "{}") || {}; } catch (e) { return {}; } }
  var STATS = loadStats();
  function saveStats() { try { W.localStorage.setItem(STATKEY, JSON.stringify(STATS)); } catch (e) { } }
  function ranked() { return RULES.slice().sort(function (a, b) { var sa = STATS[a.id] || { ok: 0, n: 0 }, sb = STATS[b.id] || { ok: 0, n: 0 }; return (sb.ok + 1) / (sb.n + 2) - (sa.ok + 1) / (sa.n + 2); }); }
  /* up to 12 passes: each pass fixes every error a rule knows, then checks again */
  function ladder(files, onStep) {
    var fs = files.map(function (f) { return { path: f.path, text: f.text, part: f.part }; }), used = [], last = -1;
    for (var pass = 0; pass < 12; pass++) {
      var c = checkAll(fs), errs = c.findings.filter(function (x) { return x.level === "error"; });
      if (!errs.length) return { files: fs, used: used, check: c, ok: true };
      if (errs.length === last && pass > 2) break; last = errs.length;
      var changed = false;
      errs.forEach(function (x) { var f = fs.filter(function (y) { return y.path === x.file; })[0]; if (!f) return;
        var rule = ranked().filter(function (r) { return r.test(x); })[0]; if (!rule) return;
        if (rule.fix(f, x, fs)) { changed = true; used.push({ rule: rule.id, file: f.path, line: x.line, finding: x.rule + ": " + x.msg }); if (onStep) onStep(rule.id + " at " + f.path.split("/").pop() + ":" + x.line); } });
      if (!changed) break;
    }
    var c2 = checkAll(fs); return { files: fs, used: used, check: c2, ok: !c2.errors };
  }

  /* ================= the shell: dtc, the sandbox ================= */
  function b64(s) { try { return W.btoa(unescape(encodeURIComponent(s))); } catch (e) { return ""; } }
  function writeFiles(dir, files) {
    var sh = 'set -e\nB="$HOME/' + W.MeridianLabs.box() + '/' + dir + '"\nmkdir -p "$B"\n' + files.map(function (f) { return 'mkdir -p "$B/$(dirname ' + q(f.path) + ')"\nprintf %s ' + q(b64(f.text)) + ' | base64 -d > "$B/"' + q(f.path); }).join("\n") + '\necho "__W $B"';
    return W.MeridianLabs.sh(sh).then(function (o) { return o && /__W /.test(o) ? o.match(/__W (.*)/)[1].trim() : ""; });
  }
  /* dtc on every device tree of the case: the real compiler's verdict (HOST evidence) */
  function dtc(dir, files) {
    var dts = files.filter(function (f) { return /\.dts$/.test(f.path); }); if (!dts.length) return Promise.resolve({ ran: false, why: "no device tree" });
    return W.MeridianLabs.sh('command -v dtc >/dev/null || { echo __NODTC; exit 0; }\ncd "$HOME/' + W.MeridianLabs.box() + '/' + dir + '"\n' + dts.map(function (f) { return 'echo "__D ' + f.path + '"; dtc -q -I dts -O dtb -o /dev/null ' + q(f.path) + ' 2>&1; echo "__RC=$?"'; }).join("\n")).then(function (o) {
      if (o == null) return { ran: false, why: "Termux did not answer" };
      if (/__NODTC/.test(o)) return { ran: false, why: "dtc is not installed in Termux (pkg install dtc)" };
      var bad = o.split("__D ").slice(1).filter(function (b) { return !/__RC=0/.test(b); });
      return { ran: true, ok: !bad.length, out: o.replace(/__RC=\d+/g, "").trim() };
    });
  }
  /* a kernel module, built against the fetched common kernel once modules_prepare has run there */
  function kbuild(dir) {
    return W.MeridianLabs.sh('K="$HOME/' + W.MeridianLabs.box() + '/library/ack"\n[ -f "$K/Makefile" ] || { echo __NOK; exit 0; }\n[ -f "$K/include/generated/autoconf.h" ] || { echo __NOPREP; exit 0; }\ncd "$HOME/' + W.MeridianLabs.box() + '/' + dir + '/drivers/meridian" || { echo __NODIR; exit 0; }\ntimeout 1800 make -C "$K" M="$PWD" ARCH=arm64 LLVM=1 modules 2>&1 | tail -n 40; echo "__RC=$?"; ls *.ko 2>/dev/null | sed "s/^/__KO /"').then(function (o) {
      if (o == null) return { ran: false, why: "Termux did not answer" };
      if (/__NOK/.test(o)) return { ran: false, why: "the Android Common Kernel is not fetched (Labs › Library)" };
      if (/__NOPREP/.test(o)) return { ran: false, why: "the common kernel is not prepared for module builds yet (Prepare it below; it runs gki_defconfig and modules_prepare once)" };
      if (/__NODIR/.test(o)) return { ran: false, why: "no driver in this case" };
      var ko = (o.match(/__KO (\S+)/g) || []).map(function (s) { return s.slice(5); });
      return { ran: true, ok: ko.length > 0, ko: ko, out: o.replace(/__KO .*/g, "").trim() };
    });
  }
  function prepareKernel(onOut) {
    return W.MeridianLabs.sh('K="$HOME/' + W.MeridianLabs.box() + '/library/ack"\n[ -f "$K/Makefile" ] || { echo __NOK; exit 0; }\nfor t in make clang ld.lld bison flex bc perl python3; do command -v $t >/dev/null || echo "__MISS $t"; done\ncd "$K" && timeout 3600 make ARCH=arm64 LLVM=1 gki_defconfig 2>&1 | tail -n 5 && timeout 3600 make ARCH=arm64 LLVM=1 -j"$(nproc)" modules_prepare 2>&1 | tail -n 20; echo "__RC=$?"; [ -f include/generated/autoconf.h ] && echo __READY');
  }

  /* ================= cases and the Auto feed ================= */
  function load() { try { return JSON.parse(W.localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  var S = load();
  S.comps = S.comps || ["hal:vibrator", "drv-i2c-iio"]; S.level = S.level || "normal"; S.kind = S.kind || "practice";
  S.files = S.files || 2; S.faults = S.faults || 1; S.gap = S.gap || 20; S.cycles = S.cycles == null ? 0 : S.cycles;
  S.count = S.count || { cases: 0, fixed: 0, failed: 0, byLadder: 0, byFixer: 0 }; S.recent = S.recent || [];
  var LEVELS = { easy: { name: "Easy", files: 1, faults: 1, what: "one file, one fault: a quick win" }, normal: { name: "Normal", files: 2, faults: 1, what: "a part and its pair (service + VINTF, driver + device tree)" },
    hard: { name: "Hard", files: 4, faults: 2, what: "most of the stack, two faults that can sit in different files" }, expert: { name: "Expert", files: 6, faults: 3, what: "the whole stack, three faults across it" } };
  function save() { try { var o = {}; for (var k in S) if (k !== "busy" && k !== "cur" && k !== "timer") o[k] = S[k]; o.recent = S.recent.slice(-12); W.localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { } }
  var run = { on: false, n: 0, busy: false, cur: null, timer: 0 };

  /* one case: write, check, repair, verify, keep */
  function oneCase(comp, seed) {
    var r = rng(seed), clean = filesFor(comp, S.files, r), broken = clean.map(function (f) { return { path: f.path, text: f.text, part: f.part }; });
    var faults = inject(broken, S.faults, r);
    var c = { id: "ag" + seed.toString(36), comp: comp, at: now(), files: clean.map(function (f) { return f.path; }), faults: faults, stage: 1, notes: [] };
    run.cur = c; paintCase();
    var cleanChk = checkAll(clean), key = meaning(clean, cleanChk), dir = "gen/" + c.id;
    function step(s, note) { c.stage = s; if (note) c.notes.push(note); paintCase(); }
    var first = checkAll(broken);
    c.found = first.errors;
    step(2, first.errors + " errors found by the checks" + (cleanChk.errors ? " (the clean case has " + cleanChk.errors + ": the parsers' limits)" : ""));
    var lad = ladder(broken, function (s) { step(2, "repair: " + s); });
    function verify(files, by) {
      var chk = checkAll(files), m = meaning(files, chk), same = Object.keys(key).every(function (k) { return key[k] === m[k]; });
      return writeFiles(dir, files).then(function () { return dtc(dir, files); }).then(function (d) {
        var pass = chk.errors <= cleanChk.errors && same && (!d.ran || d.ok);
        return { pass: pass, chk: chk, same: same, dtc: d, by: by, files: files };
      });
    }
    step(3, lad.used.length ? lad.used.length + " changes by the repair ladder" : "the repair ladder had no rule for these findings");
    return verify(lad.files, "ladder").then(function (v) {
      if (v.pass) return v;
      var A = W.MeridianAndroidEng, fixer = W.MeridianDiag && W.MeridianDiag.fixCase;
      if (!A || !A.tasks || !fixer) { v.why = "The Fixer's models are not available; the ladder did not finish it."; return v; }
      step(3, "the Fixer takes over (Android Lab's repair loop)");
      var t = A.tasks.create({ title: "Labs case " + c.id + " (" + comp + ")", goal: "Fix the errors the checks report; change nothing else.", files: lad.files.map(function (f) { return { path: f.path, text: f.text }; }), scope: lad.files.map(function (f) { return f.path; }) });
      if (!t || !t.ok) { v.why = "The Fixer could not open a task: " + (t && t.why || "no answer"); return v; }
      var tid = t.task.id;
      return A.tasks.loop(tid, { max: 3, approve: function () { return { broad: true }; } }).then(function () {
        var got = {}; (A.tasks.files(tid) || []).forEach(function (x) { got[x.path] = x.text; });
        var fs2 = lad.files.map(function (f) { return { path: f.path, text: typeof got[f.path] === "string" ? got[f.path] : f.text, part: f.part }; });
        try { A.tasks.remove(tid); } catch (e) { }
        return verify(fs2, "fixer");
      });
    }).then(function (v) {
      step(4, v.dtc && v.dtc.ran ? "dtc " + (v.dtc.ok ? "compiles the device tree" : "refuses the device tree") : v.dtc && v.dtc.why ? "dtc not run: " + v.dtc.why : "");
      c.verdict = v.pass ? "fixed" : "not fixed"; c.by = v.by; c.used = lad.used;
      c.why = v.pass ? "" : v.why || (v.chk.errors > cleanChk.errors ? v.chk.errors + " errors left" : !v.same ? "the errors are gone, but the files no longer mean what the case meant (a rule changed the wrong thing)" : "dtc refused the device tree");
      lad.used.forEach(function (u) { var s = STATS[u.rule] = STATS[u.rule] || { ok: 0, n: 0 }; s.n++; if (v.pass && v.by === "ladder") s.ok++; }); saveStats();
      S.count.cases++; if (v.pass) { S.count.fixed++; if (v.by === "ladder") S.count.byLadder++; else S.count.byFixer++; } else S.count.failed++;
      c.diff = diffAll(broken, v.files || lad.files);
      S.recent.push({ id: c.id, comp: comp, at: c.at, verdict: c.verdict, by: c.by, faults: faults.map(function (f) { return f.what + " (" + f.path.split("/").pop() + ")"; }), why: c.why, used: lad.used.map(function (u) { return u.rule; }) });
      save();
      if (!v.pass) { step(6, c.why); return c; }
      return card(c, broken, v.files || lad.files, first).then(function (p) {
        if (p && p.ok !== false && p.id) step(5, "kept: a card in Core's library");
        else step(6, "The checks passed. Core did not keep the card" + (p && p.why ? ": " + String(p.why).slice(0, 160) : "."));
        return c;
      });
    });
  }
  function diffAll(a, b) { return a.map(function (f, i) { var g = b[i]; if (!g || g.text === f.text) return ""; var al = lines(f.text), bl = lines(g.text), out = ["--- " + f.path, "+++ " + f.path]; var n = Math.max(al.length, bl.length); for (var k = 0; k < n; k++) { if (al[k] !== bl[k]) { if (al[k] != null) out.push("-" + al[k]); if (bl[k] != null) out.push("+" + bl[k]); } } return out.join("\n"); }).filter(Boolean).join("\n"); }
  function card(c, broken, fixed, first) {
    var E = W.MeridianEngines;
    if (!E || typeof E.ask !== "function") return Promise.resolve({ ok: false, why: "Core's library is not in this build" });
    var sig = first.findings.filter(function (x) { return x.level === "error"; }).map(function (x) { return x.rule; }).sort().join("+") || "android";
    /* "verified": checks passed after the repair. Nothing ran these files in the Sandbox, so the card may not say proven */
    var ev = "android-gen static checks passed" + (c.by ? " (" + c.by + ")" : "");
    var fix = { kind: "fix", tier: "verified", lang: "android-" + (c.comp.split(":")[0]), error: { signature: "android " + sig, text: first.findings.slice(0, 3).map(function (x) { return x.rule + ": " + x.msg; }).join(" | ").slice(0, 400) },
      fixed: diffAll(broken, fixed).slice(0, 4000), source: "generator", tools: { repair: c.by === "ladder" ? "ladder:" + c.used.map(function (u) { return u.rule; }).join(",") : "fixer" }, case: c.id };
    return E.ask("knowledge", "keep", { fix: fix, evidence: ev }, { from: "labs" }).then(function (r) {
      if (r && r.state === "done" && r.output && r.output.id) { c.card = r.output.id; return { ok: true, id: r.output.id, merged: !!r.output.merged }; }
      return { ok: false, why: (r && r.why) || "Core did not take the card" };
    }, function (e) { return { ok: false, why: String((e && e.message) || e || "Core did not take the card") }; });
  }
  function next() {
    if (!run.on || run.busy) return;
    if (S.cycles && run.n >= S.cycles) { run.on = false; paint(); say("Android Auto feed: " + run.n + " cases done."); return; }
    run.busy = true; run.n++;
    var comp = S.comps[(run.n - 1) % S.comps.length] || "hal:vibrator";
    oneCase(comp, (now() ^ (run.n * 2654435761)) >>> 0).then(function () { run.busy = false; paint(); if (run.on) run.timer = setTimeout(next, S.gap * 1000); }, function (e) { run.busy = false; run.on = false; paint(); say("The case stopped: " + (e && e.message || e)); });
  }
  function feed(on) { run.on = !!on; clearTimeout(run.timer); if (run.on) { run.n = 0; next(); } paint(); }

  /* ================= "make it": a component you describe ================= */
  function make(o) {
    var files = /^hal:/.test(o.comp) ? halFiles(o.comp.slice(4), { tag: o.tag, lazy: o.lazy }) : drvFiles(o.comp, { name: o.name, addr: o.addr });
    var name = (/^hal:/.test(o.comp) ? o.comp.slice(4) + "-" + (o.tag || "meridian") : (o.name || o.comp)).replace(/[^\w.-]/g, "_"), chk = checkAll(files), dir = "import/repo/" + name;
    return writeFiles(dir, files).then(function (path) {
      var item = path && W.MeridianLabs && W.MeridianLabs.adopt ? W.MeridianLabs.adopt({ kind: "repo", name: name, files: files.length }) : null;
      return dtc(dir, files).then(function (d) { return { files: files, check: chk, dir: dir, path: path, dtc: d, item: item }; }); });
  }

  /* ================= your own Android files ================= */
  function own(files) {
    var first = checkAll(files), lad = ladder(files);
    return { first: first, after: lad.check, files: lad.files, used: lad.used, diff: diffAll(files, lad.files) };
  }

  /* ================= SELinux, our own tools ================= */
  /* denials to rules: avc lines (or the Test tab's grouped lines) become allow rules, one per source, target and class,
     permissions merged; checked by Android Lab's parser. A rule written from a denial is a proposal: the domain may need
     a narrower type instead, and neverallows decide in the end (the build checks them). */
  function denialRules(text) {
    var g = {}, order = [], n = 0;
    String(text || "").split("\n").forEach(function (l) {
      var m = l.match(/denied\s+\{([^}]+)\}.*?scontext=u:r:([\w]+):.*?tcontext=u:\w+:([\w]+):.*?tclass=(\w+)/) || l.match(/^\s*\d+×\s+(\w+) → (\w+) : (\w+) \{([^}]+)\}/);
      if (!m) return; n++;
      var src, tgt, cls, perms; if (/denied/.test(l)) { perms = m[1]; src = m[2]; tgt = m[3]; cls = m[4]; } else { src = m[1]; tgt = m[2]; cls = m[3]; perms = m[4]; }
      var k = src + " " + tgt + ":" + cls; if (!g[k]) { g[k] = { src: src, tgt: tgt, cls: cls, perms: [] }; order.push(k); }
      perms.trim().split(/\s+/).forEach(function (p) { if (p && g[k].perms.indexOf(p) < 0) g[k].perms.push(p); });
    });
    var rules = order.map(function (k) { var r = g[k]; r.perms.sort(); return r; }), warn = [];
    rules.forEach(function (r) { if (/^(untrusted_app|isolated_app|platform_app|priv_app)/.test(r.src)) warn.push(r.src + ": an app domain; the platform's neverallows forbid most of what apps are denied. Fix the app, not the policy."); if (r.src === r.tgt && /^(capability|capability2)$/.test(r.cls)) warn.push(r.src + " asks for " + r.perms.join(" ") + " capability: give it only if the service really needs it."); });
    var by = {}; rules.forEach(function (r) { (by[r.src] = by[r.src] || []).push(r); });
    var files = Object.keys(by).map(function (src) { return { path: "sepolicy/vendor/" + src + ".te", text: "# from " + by[src].length + " denial group(s), written by Labs: review before use\n" + by[src].map(function (r) { return "allow " + r.src + " " + r.tgt + ":" + r.cls + " " + (r.perms.length > 1 ? "{ " + r.perms.join(" ") + " }" : r.perms[0]) + ";"; }).join("\n") + "\n" }; });
    var chk = files.length ? checkAll(files) : { errors: 0, findings: [] };
    return { lines: n, rules: rules, files: files, check: chk, warn: warn };
  }
  /* policy search: which allow (and neverallow) rules let a source reach a target, in the files given */
  function policySearch(files, q) {
    var A = W.MeridianAndroidEng, out = []; if (!A || !A.checkOne) return out;
    var m = function (set, want) { return !want || set.indexOf(want) >= 0 || set.some(function (x) { return x.replace(/^~/, "") === want; }); };
    files.forEach(function (f) { var e = A.checkOne({ path: f.path, text: f.text }); if (e.kind !== "sepolicy-te") return;
      (e.facts.allows || []).concat((e.facts.nevers || []).map(function (r) { r.never = true; return r; })).forEach(function (r) {
        if (m(r.src, q.src) && m(r.tgt, q.tgt) && m(r.cls, q.cls) && (!q.perm || r.perms.indexOf(q.perm) >= 0 || r.perms.indexOf("*") >= 0)) out.push({ file: f.path, line: r.line, kind: r.kind || (r.never ? "neverallow" : "allow"), src: r.src, tgt: r.tgt, cls: r.cls, perms: r.perms });
      }); });
    return out;
  }
  function loadTe() {
    var it = null; try { it = W.MeridianLabs.target().component; } catch (e) { }
    var base = it ? '"$HOME/' + W.MeridianLabs.box() + '/import/' + it.kind + '/' + it.name + '"' : '"$HOME/' + W.MeridianLabs.box() + '"';
    return W.MeridianLabs.sh('U="$HOME/' + W.MeridianLabs.box() + '/unpacked/' + (it ? it.kind + "/" + it.name : "") + '"; B=' + base + '; [ -d "$U" ] && B="$U"\ncd "$B" 2>/dev/null || { echo __NODIR; exit 0; }\nfind . -type f -name "*.te" -size -96k 2>/dev/null | head -n 120 | while IFS= read -r f; do echo "__F ${f#./}"; base64 -w0 "$f"; echo; done').then(function (o) {
      if (o == null || /__NODIR/.test(o)) return [];
      return o.split("__F ").slice(1).map(function (b) { var nl = b.indexOf("\n"); try { return { path: b.slice(0, nl).trim(), text: decodeURIComponent(escape(W.atob(b.slice(nl + 1).split("\n")[0].trim()))) }; } catch (e) { return null; } }).filter(Boolean);
    });
  }

  /* ================= the page ================= */
  var SE = { text: "", res: null, files: [], q: { src: "", tgt: "", cls: "", perm: "" }, hits: null, why: "" };
  var M = { make: null, own: null, ownRows: [{ path: "vendor/etc/init/my-hal.rc", text: "" }], build: "", mk: { comp: "hal:vibrator", tag: "meridian", lazy: false, name: "", addr: "39" } };
  function stagesHtml(c) {
    var st = ["Write the case", "Check it", "Repair", "Verify (and dtc)", "Kept as a card"], s = c ? c.stage : 0, no = c && c.stage === 6;
    return '<ol class="gnstages mf-steps">' + st.map(function (x, i) { var k = i + 1, cl = no && k === 5 ? "now no" : s > k || (s === 5 && k === 5) ? "done" : s === k ? "now" : ""; return '<li class="' + cl + '"><span>' + k + '</span>' + (no && k === 5 ? "Not kept" : E(x)) + '</li>'; }).join("") + '</ol>';
  }
  function caseHtml() { var c = run.cur;
    return '<div id="agcase">' + stagesHtml(c) + (c ? '<p class="lte-fine"><b>' + E(c.comp) + '</b> · ' + c.files.length + ' files · faults: ' + E(c.faults.map(function (f) { return f.what; }).join("; ") || "none could be placed") + '</p>' + (c.notes.length ? '<pre class="lbx-out">' + E(c.notes.slice(-8).join("\n")) + '</pre>' : '') + (c.diff ? '<details><summary>The change</summary><pre class="lbx-out">' + E(c.diff.slice(0, 4000)) + '</pre></details>' : '') : '<p class="lte-fine">No case yet.</p>') + '</div>'; }
  function paintCase() { var el = $("agcase"); if (el) { var t = D.createElement("div"); t.innerHTML = caseHtml(); el.replaceWith(t.firstChild); } var c = $("agcount"); if (c) c.outerHTML = countHtml(); }
  function countHtml() { var k = S.count; return '<p class="lte-fine" id="agcount">Cases ' + k.cases + ' · fixed ' + k.fixed + ' (ladder ' + k.byLadder + ', Fixer ' + k.byFixer + ') · not fixed ' + k.failed + '</p>'; }
  function kindsHtml() { return '<div class="gnkrow mf-tabs" role="radiogroup" aria-label="What to do">' + [["practice", "Practice cases"], ["make", "Make a component"], ["own", "Your Android files"], ["selinux", "SELinux"], ["map", "The whole phone"]].map(function (x) { return '<button type="button" role="radio" data-ag="kind" data-v="' + x[0] + '" aria-checked="' + (S.kind === x[0]) + '">' + x[1] + '</button>'; }).join("") + '</div>'; }
  function practiceHtml() {
    var lv = '<div class="gnlvl">' + Object.keys(LEVELS).map(function (k) { var l = LEVELS[k]; return '<button type="button" data-ag="level" data-v="' + k + '" aria-checked="' + (S.level === k) + '"><b>' + l.name + '</b><small>' + l.files + (l.files > 1 ? " files" : " file") + " · " + l.faults + (l.faults > 1 ? " faults" : " fault") + '</small><i>' + E(l.what) + '</i></button>'; }).join("") + '</div>';
    var comps = COMPONENTS.map(function (g) { return '<p class="gnkick">' + E(g.group) + '</p><div class="gnkrow mf-tabs">' + g.items.map(function (x) { return '<button type="button" data-ag="comp" data-v="' + E(x.id) + '" aria-checked="' + (S.comps.indexOf(x.id) >= 0) + '">' + E(x.name) + '</button>'; }).join("") + '</div>'; }).join("");
    var sl = function (k, label, min, max, unit, v, help) { return '<label class="lbx-sl"><span><b>' + label + '</b><output id="agv-' + k + '">' + (k === "cycles" && !v ? "until stopped" : v + (unit ? " " + unit : "")) + '</output></span><input type="range" min="' + min + '" max="' + max + '" value="' + v + '" data-agset="' + k + '" aria-label="' + label + '">' + (help ? '<small>' + help + '</small>' : '') + '</label>'; };
    return '<section class="pmcard pmgen"><div class="gnhead"><div><span class="gnkick">Android Auto feed</span><b class="pmlbl">Practice cases for the Fixer</b></div><button type="button" class="gnsw" role="switch" data-ag="feed" aria-checked="' + run.on + '"><i></i><span>Auto feed</span></button></div>'
      + '<p class="pmfine">Writes real Android parts with known faults, repairs them (the repair ladder first, then the Fixer), and keeps only what the checks and the answer key prove. Each case runs in its own sandbox folder (gen/&lt;case&gt;).</p>'
      + '<p class="gnkick">What to practise on (pick several)</p>' + comps + '<p class="gnkick">Level</p>' + lv
      + sl("files", "Files per case", 1, 6, "", S.files, "How much of the stack a case holds.") + sl("faults", "Faults per case", 1, 3, "", S.faults, "") + sl("gap", "Pause between cases", 0, 600, "s", S.gap, "") + sl("cycles", "Cases", 0, 200, "", S.cycles, "0 runs until you stop it.")
      + '<div class="lbx-row"><button type="button" class="ghost" data-ag="one">Run one case</button></div>' + countHtml() + caseHtml()
      + (S.recent.length ? '<details><summary>Recent cases (' + S.recent.length + ')</summary>' + S.recent.slice(-12).reverse().map(function (x) { return '<p class="lte-fine"><span class="lte-st ' + (x.verdict === "fixed" ? "ok" : "er") + '">' + E(x.verdict) + '</span> ' + E(x.comp) + ' · ' + E(x.faults.join("; ")) + (x.by ? " · by " + E(x.by) : "") + (x.why ? " · " + E(x.why) : "") + '</p>'; }).join("") + '</details>' : '') + '</section>';
  }
  function makeHtml() {
    var mk = M.mk, opts = COMPONENTS.slice(0, 2).map(function (g) { return '<optgroup label="' + E(g.group) + '">' + g.items.map(function (x) { return '<option value="' + E(x.id) + '"' + (mk.comp === x.id ? " selected" : "") + '>' + E(x.name) + '</option>'; }).join("") + '</optgroup>'; }).join("");
    var hal = /^hal:/.test(mk.comp), r = M.make;
    return '<section class="pmcard"><b class="pmlbl">Make a component</b><p class="pmfine">Writes the whole stack for one part, checks it, compiles what this phone can compile, and saves it in the sandbox as material (import/repo/&lt;name&gt;), so Labs › Test can test it like anything you copied in.</p>'
      + '<label class="lbx-l">Component<select id="agmk-comp">' + opts + '</select></label>'
      + (hal ? '<label class="lbx-l">Service tag (the binary is &lt;package&gt;-service.&lt;tag&gt;)<input id="agmk-tag" type="text" spellcheck="false" value="' + E(mk.tag) + '"></label><label class="lbx-chk"><input id="agmk-lazy" type="checkbox"' + (mk.lazy ? " checked" : "") + '> Lazy: servicemanager starts it on demand</label>'
        : '<label class="lbx-l">Driver name (C identifier)<input id="agmk-name" type="text" spellcheck="false" placeholder="meridian_als" value="' + E(mk.name) + '"></label>' + (mk.comp === "drv-i2c-iio" ? '<label class="lbx-l">I2C address (hex)<input id="agmk-addr" type="text" spellcheck="false" value="' + E(mk.addr) + '"></label>' : ''))
      + '<div class="lbx-row"><button type="button" class="btn" data-ag="make">Make it</button>' + (r && !hal ? '<button type="button" class="ghost" data-ag="kbuild">Build the module (.ko)</button>' : '') + (r && r.item ? '<button type="button" class="ghost" data-ag="test" data-v="' + E(r.item) + '">Test it</button>' : '') + '</div>'
      + (r ? '<p class="lte-fine"><span class="lte-st ' + (r.check.errors ? "er" : "ok") + '">' + (r.check.errors ? "FAIL" : "PASS") + '</span> ' + r.files.length + ' files · ' + r.check.errors + ' errors · ' + (r.check.findings.length - r.check.errors) + ' warnings (SOURCE) · ' + (r.dtc.ran ? (r.dtc.ok ? '<span class="lte-st ok">dtc PASS</span> HOST' : '<span class="lte-st er">dtc FAIL</span>') : 'dtc: ' + E(r.dtc.why || "no device tree")) + (r.path ? ' · saved in <code>~/' + E(r.path.replace(/^.*?\.meridian/, ".meridian")) + '</code>' : ' · not saved (Termux did not answer)') + '</p>'
        + r.files.map(function (f) { return '<details><summary>' + E(f.path) + '</summary><pre class="lbx-out">' + E(f.text) + '</pre></details>'; }).join("") + (r.check.findings.length ? '<pre class="lbx-out">' + E(r.check.findings.map(function (x) { return x.level + " " + x.file + ":" + x.line + " " + x.rule + " " + x.msg; }).join("\n")) + '</pre>' : '') : '')
      + (M.build ? '<pre class="lbx-out">' + E(M.build) + '</pre>' : '') + '<div class="lbx-row"><button type="button" class="ghost" data-ag="prepare">Prepare the common kernel for module builds</button></div><p class="lte-fine">Runs gki_defconfig and modules_prepare once in the fetched Android Common Kernel (Labs › Library). It needs make, clang, lld, bison, flex, bc, perl and python3 in Termux, and takes minutes.</p></section>';
  }
  function ownHtml() {
    var r = M.own;
    return '<section class="pmcard"><b class="pmlbl">Your Android files</b><p class="pmfine">Paste one or more files (init .rc, SELinux .te or contexts, VINTF XML, Android.bp, device tree, Kconfig, a defconfig fragment, a driver in C). The path tells what kind of file it is. They are checked together, so a service, its domain, its label and its HAL entry are checked against each other.</p>'
      + M.ownRows.map(function (row, i) { return '<div class="lbx-item"><label class="lbx-l">Path<input type="text" spellcheck="false" data-agown="path" data-i="' + i + '" value="' + E(row.path) + '"></label><label class="lbx-l">Contents<textarea rows="6" spellcheck="false" data-agown="text" data-i="' + i + '">' + E(row.text) + '</textarea></label>' + (M.ownRows.length > 1 ? '<button type="button" class="ghost" data-ag="ownrm" data-i="' + i + '">Remove this file</button>' : '') + '</div>'; }).join("")
      + '<div class="lbx-row"><button type="button" class="ghost" data-ag="ownadd">Add a file</button><button type="button" class="btn" data-ag="owncheck">Check and repair</button></div>'
      + (r ? '<p class="lte-fine"><span class="lte-st ' + (r.first.errors ? "er" : "ok") + '">before: ' + r.first.errors + ' errors</span> <span class="lte-st ' + (r.after.errors ? "er" : "ok") + '">after the ladder: ' + r.after.errors + ' errors</span> · ' + r.used.length + ' changes</p>'
        + (r.first.findings.length ? '<pre class="lbx-out">' + E(r.first.findings.map(function (x) { return x.level + " " + x.file + ":" + x.line + " " + x.rule + " " + x.msg; }).join("\n")) + '</pre>' : '')
        + (r.diff ? '<details open><summary>The repair</summary><pre class="lbx-out">' + E(r.diff) + '</pre></details><div class="lbx-row"><button type="button" class="ghost" data-ag="ownapply">Use the repaired files</button>' + (r.after.errors ? '<button type="button" class="ghost" data-ag="ownfixer">Open in the Fixer</button>' : '') + '</div>' : r.first.errors ? '<div class="lbx-row"><button type="button" class="ghost" data-ag="ownfixer">Open in the Fixer</button></div>' : '') : '')
      + '</section>';
  }
  function mapHtml() {
    var Mp = W.MeridianAndroidMap; if (!Mp) return '<section class="pmcard"><p class="pmfine">The Android map (meridian-android-map.js) did not load.</p></section>';
    var cv = Mp.coverage(), env = {}, K = W.MeridianLabsKnowledge, kn = K ? K.index() : null; try { env = W.MeridianLabs.target().env || {}; } catch (e) { }
    return '<section class="pmcard"><b class="pmlbl">The whole phone</b><p class="pmfine">' + cv.components + ' parts in ' + Mp.layers().length + ' layers. Labs tests ' + cv.test + ', makes ' + cv.make + ', builds ' + cv.build + ' (on this phone or a runner) and finds sources for ' + cv.find + '. Empty means not yet: the map is the list of what is still missing.' + (kn ? ' The knowledge tree places ' + kn.all.length + ' of its ' + kn.n + ' cards on these parts.' : '') + '</p>'
      + Mp.layers().map(function (l) { var cs = Mp.components(l.id); return '<details><summary><b>' + E(l.name) + '</b> · ' + cs.length + ' parts</summary><p class="lte-fine">' + E(l.what) + '</p>' + cs.map(function (c) {
        var tag = function (on, label) { return '<span class="lte-st ' + (on ? "ok" : "nt") + '">' + label + '</span>'; }, q0 = c.find.map(function (f) { return Mp.fill(f, env); }).filter(Boolean)[0] || "";
        return '<div class="lbx-item"><div class="lbx-it"><b>' + E(c.name) + '</b><span>' + E(c.what) + '</span></div><p class="lte-fine">Files: ' + E(c.parts.join(", ")) + '</p><p>' + tag(c.test.length, "test") + ' ' + tag(c.make.length, "make") + ' ' + tag(!!c.build, c.build ? "build: " + (Mp.builders[c.build] || {}).where : "build") + ' ' + tag(!!q0, "find") + '</p>'
          + (W.MeridianLabsKnowledge ? W.MeridianLabsKnowledge.partHtml(c.id) : '') + (q0 || c.make.length ? '<div class="lbx-row">' + (c.make.length ? '<button type="button" class="ghost" data-ag="mapmake" data-v="' + E(c.make[0]) + '">Practise / make</button>' : '') + (q0 ? '<button type="button" class="ghost" data-ag="mapfind" data-v="' + E(q0) + '">Find on GitHub</button>' : '') + '</div>' : '') + '</div>'; }).join("") + '</details>'; }).join("") + '</section>';
  }
  function html() { setTimeout(function () { }, 0);
    return '<div id="agroot" class="lte">' + '<section class="pmcard"><b class="pmlbl">What to do</b>' + kindsHtml() + '</section>'
      + (S.kind === "practice" ? practiceHtml() : S.kind === "make" ? makeHtml() : S.kind === "own" ? ownHtml() : S.kind === "selinux" ? seHtml() : mapHtml()) + '</div>'; }
  function seHtml() {
    var r = SE.res, h = SE.hits;
    return '<section class="pmcard"><b class="pmlbl">Denials to rules</b><p class="pmfine">Paste avc lines from logcat or dmesg, or take the denials Labs › Test found on this phone. Labs groups them by source, target and class, merges the permissions, writes the allow rules and checks them. A rule from a denial is a proposal: a narrower type is often the right fix, and the build\'s neverallows decide.</p>'
      + '<label class="lbx-l">Denials<textarea id="agse-text" rows="6" spellcheck="false" placeholder="avc:  denied  { read } for … scontext=u:r:hal_camera_default:s0 tcontext=u:object_r:vendor_camera_prop:s0 tclass=file">' + E(SE.text) + '</textarea></label>'
      + '<div class="lbx-row"><button type="button" class="ghost" data-ag="selast">Use the last Test run</button><button type="button" class="btn" data-ag="serules">Write the rules</button></div>'
      + (r ? '<p class="lte-fine">' + r.lines + ' denial lines · ' + r.rules.length + ' rules · <span class="lte-st ' + (r.check.errors ? "er" : "ok") + '">' + (r.check.errors ? r.check.errors + " errors" : "parses clean") + '</span></p>' + r.files.map(function (f) { return '<p class="lte-fine"><b>' + E(f.path) + '</b></p><pre class="lbx-out">' + E(f.text) + '</pre>'; }).join("") + (r.warn.length ? '<pre class="lbx-out">' + E(r.warn.join("\n")) + '</pre>' : '') : '') + '</section>'
      + '<section class="pmcard"><b class="pmlbl">Policy search</b><p class="pmfine">Which allow and neverallow rules let a source reach a target, in the .te files of the material you chose in Labs (or the whole session). Leave a field empty to match anything.</p>'
      + ["src", "tgt", "cls", "perm"].map(function (k) { return '<label class="lbx-l">' + { src: "Source type (domain)", tgt: "Target type", cls: "Class", perm: "Permission" }[k] + '<input type="text" spellcheck="false" data-agse="' + k + '" value="' + E(SE.q[k]) + '"></label>'; }).join("")
      + '<div class="lbx-row"><button type="button" class="btn" data-ag="sesearch">Search</button></div>' + (SE.why ? '<p class="lte-fine">' + E(SE.why) + '</p>' : '')
      + (h ? '<p class="lte-fine">' + h.length + ' rules in ' + SE.files.length + ' .te files</p><pre class="lbx-out">' + E(h.map(function (x) { return x.file + ":" + x.line + "  " + x.kind + " {" + x.src.join(" ") + "} {" + x.tgt.join(" ") + "}:{" + x.cls.join(" ") + "} {" + x.perms.join(" ") + "}"; }).join("\n") || "No rule matches.") + '</pre>' : '') + '</section>';
  }
  function paint() { var el = $("agroot"); if (!el) return; var t = D.createElement("div"); t.innerHTML = html(); el.replaceWith(t.firstChild); }

  D.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-ag]"); if (!b || !b.closest("#agroot")) return;
    var a = b.getAttribute("data-ag"), v = b.getAttribute("data-v"), i = Number(b.getAttribute("data-i"));
    if (a === "kind") { S.kind = v; save(); paint(); }
    else if (a === "level") { S.level = v; S.files = LEVELS[v].files; S.faults = LEVELS[v].faults; save(); paint(); }
    else if (a === "comp") { var at = S.comps.indexOf(v); if (at >= 0) { if (S.comps.length > 1) S.comps.splice(at, 1); } else S.comps.push(v); save(); paint(); }
    else if (a === "feed") feed(!run.on);
    else if (a === "one") { if (run.busy) return; run.busy = true; oneCase(S.comps[Math.floor(Math.random() * S.comps.length)], (now() >>> 0)).then(function () { run.busy = false; paint(); }, function () { run.busy = false; paint(); }); }
    else if (a === "make") { readMk(); make(M.mk).then(function (r) { M.make = r; paint(); }); }
    else if (a === "kbuild" && M.make) { M.build = "Building the module against the prepared common kernel…"; paint(); kbuild(M.make.dir).then(function (k) { M.build = k.ran ? (k.ok ? "Built: " + k.ko.join(", ") + "\n\n" : "The build failed:\n\n") + k.out : "Not built: " + k.why; paint(); }); }
    else if (a === "prepare") { M.build = "Preparing the common kernel (gki_defconfig, modules_prepare)…"; paint(); prepareKernel().then(function (o) { M.build = o == null ? "Termux did not answer." : /__NOK/.test(o) ? "Fetch the Android Common Kernel first (Labs › Library)." : (/__READY/.test(o) ? "Ready for module builds.\n\n" : "Not ready:\n\n") + o.replace(/__MISS (\S+)/g, "missing in Termux: $1").replace(/__RC=\d+|__READY/g, "").trim(); paint(); }); }
    else if (a === "ownadd") { readOwn(); M.ownRows.push({ path: "", text: "" }); paint(); }
    else if (a === "ownrm") { readOwn(); M.ownRows.splice(i, 1); paint(); }
    else if (a === "owncheck") { readOwn(); var fs = M.ownRows.filter(function (r) { return r.path && r.text; }).map(function (r) { return { path: r.path.replace(/^\/+/, ""), text: r.text }; }); if (!fs.length) { say("A path and its contents, please."); return; } M.own = own(fs); paint(); }
    else if (a === "ownapply" && M.own) { M.ownRows = M.own.files.map(function (f) { return { path: f.path, text: f.text }; }); M.own = own(M.own.files); paint(); }
    else if (a === "ownfixer" && M.own) { try { W.MeridianLabs.fixer("android check: " + M.own.files.map(function (f) { return f.path; }).join(" "), M.own.after.findings.map(function (x) { return x.file + ":" + x.line + ": " + x.level + ": " + x.msg; }).join("\n") + "\n\n" + M.own.files.map(function (f) { return "=== " + f.path + "\n" + f.text; }).join("\n")); } catch (e) { } }
    else if (a === "test") { try { if (W.MeridianLabsEngine) W.MeridianLabsEngine.discover("item:" + v); MeridianPage.need("parallel.goNav")({ view: "labs", more: "test", openCmd: "" }); } catch (e) { } }
    else if (a === "selast") { var lr = W.MeridianLabsEngine && W.MeridianLabsEngine.runs().filter(function (x) { return x.target === "phone"; }).slice(-1)[0], dn = lr && lr.results.filter(function (x) { return x.id === "sel.denials"; })[0]; SE.text = dn && dn.log ? dn.log : ""; if (!SE.text) say("No denials in the last Test run of this phone."); SE.res = SE.text ? denialRules(SE.text) : null; paint(); }
    else if (a === "serules") { var ta = $("agse-text"); SE.text = ta ? ta.value : SE.text; SE.res = denialRules(SE.text); paint(); }
    else if (a === "sesearch") { D.querySelectorAll("[data-agse]").forEach(function (el) { SE.q[el.getAttribute("data-agse")] = el.value.trim(); }); SE.why = "Reading the .te files…"; SE.hits = null; paint(); loadTe().then(function (fs) { SE.files = fs; SE.why = fs.length ? "" : "No .te files in the chosen material or the session."; SE.hits = fs.length ? policySearch(fs, SE.q) : null; paint(); }); }
    else if (a === "mapmake") { if (/^(hal:|drv-)/.test(v)) { M.mk.comp = v; S.kind = "make"; } else { S.comps = [v]; S.kind = "practice"; } save(); paint(); }
    else if (a === "mapfind") { try { if (W.MeridianLabsLibrary && W.MeridianLabsLibrary.find) W.MeridianLabsLibrary.find(v); MeridianPage.need("parallel.goNav")({ view: "labs", more: "library", openCmd: "" }); } catch (e) { } }
  });
  function readMk() { var g = function (id) { var el = $(id); return el ? (el.type === "checkbox" ? el.checked : el.value.trim()) : null; }; var c = g("agmk-comp"); if (c) M.mk.comp = c; var t = g("agmk-tag"); if (t != null) M.mk.tag = t.replace(/[^\w.-]/g, "") || "meridian"; var l = g("agmk-lazy"); if (l != null) M.mk.lazy = l; var n = g("agmk-name"); if (n != null) M.mk.name = n.replace(/\W/g, "_"); var ad = g("agmk-addr"); if (ad != null) M.mk.addr = ad.replace(/[^0-9a-fA-F]/g, "") || "39"; }
  function readOwn() { D.querySelectorAll("[data-agown]").forEach(function (el) { var i = Number(el.getAttribute("data-i")), k = el.getAttribute("data-agown"); if (M.ownRows[i]) M.ownRows[i][k] = el.value; }); }
  D.addEventListener("change", function (ev) { if (ev.target && ev.target.id === "agmk-comp") { readMk(); M.make = null; paint(); } });
  D.addEventListener("input", function (ev) {
    var r = ev.target, k = r && r.getAttribute && r.getAttribute("data-agset"); if (!k) return;
    S[k] = Number(r.value); var o = $("agv-" + k); if (o) o.textContent = k === "cycles" && !S[k] ? "until stopped" : S[k] + (k === "gap" ? " s" : ""); save();
  });

  W.MeridianAndroidGen = {
    html: html, components: function () { return JSON.parse(JSON.stringify(COMPONENTS)); }, hals: function () { return Object.keys(HALS); }, drivers: function () { return Object.keys(DRIVERS); },
    files: filesFor, halFiles: halFiles, drvFiles: drvFiles, check: checkAll, inject: inject, ladder: ladder, meaning: meaning, oneCase: oneCase, make: make, own: own, feed: feed,
    denialRules: denialRules, policySearch: policySearch, dtc: dtc, kbuild: kbuild, prepareKernel: prepareKernel, rules: function () { return RULES.map(function (r) { return r.id; }); }, stats: function () { return JSON.parse(JSON.stringify(STATS)); },
    count: function () { return JSON.parse(JSON.stringify(S.count)); }, recent: function () { return S.recent.slice(); }, busy: function () { return run.busy; }, rng: rng,
    set: function (o) { for (var k in o) S[k] = o[k]; save(); }
  };
})(window);
