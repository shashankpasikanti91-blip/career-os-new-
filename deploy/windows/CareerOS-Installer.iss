; Career OS Self-Contained Windows 11 x64 Installer (Inno Setup 6+)
; Build prerequisites (from repository root):
;   npm run bundle:win
;   iscc deploy\windows\CareerOS-Installer.iss

#define MyAppName "Career OS"
#define MyAppPublisher "SRP AI LABS"
#define MyAppVersion "1.2.0"
#define MyAppURL "https://www.srpailabs.com"
#define MyAppSupportEmail "support@srpailabs.com"
#define MyAppRepoURL "https://github.com/shashankpasikanti/Career-OS"
#define SourceBundle "..\..\release\CareerOS-Windows-Portable"

[Setup]
AppId={{8D6B4A32-3E48-4C7A-9C18-52A47E3A1200}
AppName={#MyAppName}
AppVerName={#MyAppName} {#MyAppVersion} by {#MyAppPublisher}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppRepoURL}
AppComments=Your career. Your opportunities. Your next move. Support: {#MyAppSupportEmail}
AppContact={#MyAppSupportEmail}
AppCopyright=Copyright (c) 2026 Shashank Pasikanti (AGPL-3.0)
DefaultDirName={localappdata}\SRP-AI-LABS\Career-OS
DefaultGroupName=Career OS
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\release
OutputBaseFilename=CareerOS-Setup-x64
SetupIconFile=career-os.ico
LicenseFile=installer-terms.txt
InfoBeforeFile=installer-privacy.txt
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes
CloseApplications=yes
UninstallDisplayIcon={app}\deploy\windows\career-os.ico
UninstallDisplayName=Career OS by SRP AI LABS

[Files]
Source: "{#SourceBundle}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Career OS"; Filename: "{app}\deploy\windows\CareerOS-Local-Launcher.bat"; WorkingDir: "{app}"; IconFilename: "{app}\deploy\windows\career-os.ico"; Tasks: startmenuicon
Name: "{group}\Uninstall Career OS (Keep Personal Data)"; Filename: "{uninstallexe}"; IconFilename: "{app}\deploy\windows\career-os.ico"; Tasks: startmenuicon
Name: "{group}\Erase Career OS Personal Data (Database & Resumes)"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\deploy\windows\Uninstall-CareerOS.ps1"" -RemoveUserData"; WorkingDir: "{app}"; IconFilename: "{app}\deploy\windows\career-os.ico"; Tasks: startmenuicon
Name: "{autodesktop}\Career OS"; Filename: "{app}\deploy\windows\CareerOS-Local-Launcher.bat"; WorkingDir: "{app}"; IconFilename: "{app}\deploy\windows\career-os.ico"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Create a Desktop shortcut"; GroupDescription: "Additional shortcuts:"
Name: "startmenuicon"; Description: "Create Start Menu shortcuts"; GroupDescription: "Additional shortcuts:"

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\deploy\windows\install-local.ps1"" -Silent -SkipShortcuts -NoLaunch"; WorkingDir: "{app}"; Flags: runhidden waituntilterminated; StatusMsg: "Initializing Career OS database, encryption keys, and localhost configuration..."
Filename: "{app}\deploy\windows\CareerOS-Local-Launcher.bat"; Description: "Launch Career OS now"; Flags: nowait postinstall skipifsilent shellexec

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\deploy\windows\stop-local.ps1"""; WorkingDir: "{app}"; Flags: runhidden waituntilterminated; RunOnceId: "StopCareerOSBeforeUninstall"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  StopScript: String;
  ResultCode: Integer;
begin
  Result := '';
  StopScript := ExpandConstant('{app}\deploy\windows\stop-local.ps1');
  if FileExists(StopScript) then
  begin
    Exec('powershell.exe', '-NoProfile -ExecutionPolicy Bypass -File "' + StopScript + '"', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode);
  end;
end;

procedure RemoveDirectoryIfConfirmed();
var
  DataDir, BackupsDir, EnvFile: String;
begin
  DataDir := ExpandConstant('{app}\data');
  BackupsDir := ExpandConstant('{app}\backups');
  EnvFile := ExpandConstant('{app}\.env');
  if DirExists(DataDir) then DelTree(DataDir, True, True, True);
  if DirExists(BackupsDir) then DelTree(BackupsDir, True, True, True);
  if FileExists(EnvFile) then DeleteFile(EnvFile);
  RemoveDir(ExpandConstant('{app}'));
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  HasUserData: Boolean;
  Choice: Integer;
  ConfirmWipe: Integer;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    HasUserData := DirExists(ExpandConstant('{app}\data')) or DirExists(ExpandConstant('{app}\backups')) or FileExists(ExpandConstant('{app}\.env'));
    if HasUserData and (not UninstallSilent) then
    begin
      Choice := MsgBox(
        'Career OS application files were uninstalled cleanly.' + #13#10#13#10 +
        'KEEP MY DATA (Default — Recommended):' + #13#10 +
        'Your personal SQLite database, uploaded resumes, backups, and .env encryption keys remain safe in:' + #13#10 +
        ExpandConstant('{app}') + #13#10#13#10 +
        'Click NO to Keep My Data (recommended if upgrading or reinstalling).' + #13#10 +
        'Click YES only if you want to permanently erase all personal Career OS data.',
        mbConfirmation, MB_YESNO or MB_DEFBUTTON2
      );
      if Choice = IDYES then
      begin
        ConfirmWipe := MsgBox(
          'FINAL CONFIRMATION — PERMANENT DATA DELETION' + #13#10#13#10 +
          'Are you completely sure you want to permanently erase your SQLite database, uploaded resumes, backups, and .env secrets?' + #13#10 +
          'This action cannot be undone. Click NO to keep your data.',
          mbCriticalError, MB_YESNO or MB_DEFBUTTON2
        );
        if ConfirmWipe = IDYES then
        begin
          RemoveDirectoryIfConfirmed();
        end;
      end;
    end;
  end;
end;
