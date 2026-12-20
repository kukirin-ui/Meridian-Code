// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation;

import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Binder;
import android.os.IBinder;
import android.os.RemoteException;

import androidx.annotation.Nullable;

import meridian.phone.elevation.CallerIdentity;
import meridian.phone.elevation.ElevationPolicy;

/**
 * Binder service exposed to Meridian family apps. Protected by the signature
 * permission {@code com.meridian.permission.ELEVATION}. The calling package is
 * recorded in the local command log for every request.
 */
public final class ElevationService extends Service {
    private final IElevationService.Stub binder = new IElevationService.Stub() {
        @Override public int elevationState() {
            enforce();
            return BinderState.forClient(Elevation.get(ElevationService.this).liveState());
        }

        /* Core's own parts only (core/work Elev and Core's screens, in Core's process): another app sends a typed operation
           (runOp) or a command its user approved in its own dialog (runConfirmed) */
        @Override public ElevationResult runCommand(String command) {
            String caller = enforce();
            if (!ElevationPolicy.coreOnly(Binder.getCallingUid(), android.os.Process.myUid())) {
                return new ElevationResult(2, "", "runCommand is only for Meridian Core itself; send a typed operation (runOp) or a command the user approved (runConfirmed)");
            }
            if (command == null) return new ElevationResult(2, "", "null command");
            return Elevation.get(ElevationService.this).runCommand(caller, command);
        }

        @Override public ElevationResult forceStop(String pkg) {
            String caller = enforce();
            if (!ElevationPolicy.coreOnly(Binder.getCallingUid(), android.os.Process.myUid())) return new ElevationResult(2, "", "forceStop is Core-only; family apps must use a typed operation or user-confirmed command");
            if (pkg == null) return new ElevationResult(2, "", "null pkg");
            return Elevation.get(ElevationService.this).forceStop(caller, pkg);
        }

        @Override public ElevationResult dumpsys(String service, String[] args) {
            String caller = enforce();
            if (!ElevationPolicy.coreOnly(Binder.getCallingUid(), android.os.Process.myUid())) return new ElevationResult(2, "", "dumpsys is Core-only; family apps must use a typed operation or user-confirmed command");
            if (service == null) return new ElevationResult(2, "", "null service");
            return Elevation.get(ElevationService.this).dumpsys(caller, service, args);
        }

        @Override public ElevationResult setGameMode(String pkg, String mode) {
            String caller = enforce();
            if (!ElevationPolicy.coreOnly(Binder.getCallingUid(), android.os.Process.myUid())) return new ElevationResult(2, "", "setGameMode is Core-only; family apps must use a typed operation or user-confirmed command");
            if (pkg == null || mode == null) return new ElevationResult(2, "", "null arg");
            return Elevation.get(ElevationService.this).setGameMode(caller, pkg, mode);
        }

        @Override public ElevationResult settingsPut(String namespace, String key, String value) {
            String caller = enforce();
            if (!ElevationPolicy.coreOnly(Binder.getCallingUid(), android.os.Process.myUid())) return new ElevationResult(2, "", "settingsPut is Core-only; family apps must use a typed operation or user-confirmed command");
            if (namespace == null || key == null || value == null) {
                return new ElevationResult(2, "", "null arg");
            }
            return Elevation.get(ElevationService.this).settingsPut(caller, namespace, key, value);
        }

        @Override public ElevationResult setPriority(String pkg, String level) {
            String caller = enforce();
            if (!ElevationPolicy.coreOnly(Binder.getCallingUid(), android.os.Process.myUid())) return new ElevationResult(2, "", "setPriority is Core-only; family apps must use a typed operation or user-confirmed command");
            if (pkg == null || level == null) return new ElevationResult(2, "", "null arg");
            return Elevation.get(ElevationService.this).setPriority(caller, pkg, level);
        }

        @Override public ElevationResult runOp(String op, String[] args) {
            String caller = enforce();
            return Elevation.get(ElevationService.this).runOp(caller, op, args);
        }

        /* the app showed this exact command in its own dialog and the user tapped Run (CoreAsync.confirmRun) */
        @Override public ElevationResult runConfirmed(String command) {
            String caller = enforce();
            if (command == null || command.trim().isEmpty()) return new ElevationResult(2, "", "empty command");
            return Elevation.get(ElevationService.this).runCommand(caller + " (confirmed in its dialog)", command);
        }
    };

    @Nullable @Override public IBinder onBind(Intent intent) { return binder; }

    private String enforce() {
        /* checkCallingOrSelfPermission: Core's own screens (the 3D menu, self-test) call this
           service inside Core's process, where checkCallingPermission always says no. */
        if (checkCallingOrSelfPermission("com.meridian.permission.ELEVATION")
                != PackageManager.PERMISSION_GRANTED) {
            throw new SecurityException("missing com.meridian.permission.ELEVATION");
        }
        int uid = Binder.getCallingUid();
        String[] pkgs = getPackageManager().getPackagesForUid(uid);
        // Never authorize a typed operation based on packagesForUid()[0]: a shared UID is ambiguous.
        return CallerIdentity.requireUniquePackage(pkgs, uid);
    }
}
