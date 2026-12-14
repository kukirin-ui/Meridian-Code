# Elevation: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).
2. Keeps its own files only in its own folder: conf/, data/, log/ here.  
   Checked by: tools/check/check.py.

## Its own

1. Only an app signed with the family key reaches the helper (signature permission com.meridian.permission.ELEVATION),
   and every helper request carries the token the helper was started with.  
   Checked by: TokenCheckTest; the permission is in Core's manifest.
2. Only the phone's own debugging port on this device is used (loopback, a port Android announced).  
   Checked by: DebugPortPolicyTest.
3. A failure is reported as what happened (refused, not paired, wireless debugging off), never as a guess.  
   Checked by: LinkFailureTest.
4. App priority changes only what the shell user may change, and "normal" puts it all back.  
   Checked by: AppPriorityTest.
5. The helper's "read" and "write" requests touch only a file whose canonical path (every link resolved) is under
   /sys/ or /proc/sys/, never through a shell, never create a file, and write only a value of 1 to 64 of
   A-Z a-z 0-9 _ . , : @ + space and -.  
   Checked by: gradle :phone:elevation:test (SysFileTest)
6. The helper's "grant" and "revoke" requests run pm as argv, never through a shell, and only for an allowed pair:
   MANAGE_VIRTUAL_MACHINE and USE_CUSTOM_VIRTUAL_MACHINE to Parallel (lab/vm); anything else is refused with the reason.  
   Checked by: gradle :phone:elevation:test (GrantTest)
