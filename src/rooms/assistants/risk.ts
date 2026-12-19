// Which commands a person's BCB writes for their server need their Needpedia password before
// they run (LNP42). Tony: password boxes "if certain lines were crossed, such as deleting multiple
// files. It's annoying so it should only be used on stuff like that".
// Steps that need the password: they delete many files, wipe, stop or remove things. Empty
// when the command is an everyday one. Tony: only "stuff like that".
const RISKY: [RegExp, string][] = [
  [/\bfind\b[^\n;|&]*(-delete\b|-exec\s+rm\b)/, "delete many files"],
  [/\b(shred|wipefs|mkfs(\.\w+)?|fdisk|sfdisk|parted)\b/, "wipe a disk or files"],
  [/\bdd\b[^\n;|&]*\bof=/, "write over a disk or file"],
  [/\b(shutdown|reboot|poweroff|halt)\b|\binit\s+[06]\b/, "shut down or restart the server"],
  [/\bsystemctl\s+(\S+\s+)*(stop|disable|mask|kill|isolate)\b/, "stop a service"],
  [/\bservice\s+\S+\s+stop\b/, "stop a service"],
  [/\b(killall|pkill)\b|\bkill\s+-(9|KILL|s\s+KILL)\b/, "force programs to stop"],
  [
    /\bdocker(\s+compose|-compose)?\s+(rm|rmi|kill|stop|down|prune)\b|\bdocker\s+(system|volume|image|container|network|builder)\s+(prune|rm)\b/,
    "stop or remove containers or their data",
  ],
  [/\b(chmod|chown|chgrp)\s+(\S+\s+)*(-[a-zA-Z]*R|--recursive)\b/, "change who can use many files"],
  [/\bmv\b[^\n;|&]*[*?]/, "move many files"],
  [
    /\bgit\s+(reset\s+--hard|clean\s+-\S*f|push\s+(\S+\s+)*(-f|--force)\b)/,
    "throw away work in git",
  ],
  [/\b(drop\s+(table|database|schema)|truncate\s+table)\b/i, "delete a database's data"],
  [/\b(apt|apt-get|yum|dnf|snap)\s+(\S+\s+)*(remove|purge|autoremove)\b/, "remove programs"],
  [/\b(userdel|deluser|chpasswd)\b|\bpasswd\s+\S/, "change logins"],
  [/\bcrontab\s+-r\b/, "delete scheduled jobs"],
  [/\biptables\s+-F\b|\bufw\s+(disable|reset)\b|\bnft\s+flush\b/, "change the firewall"],
  [/>\s*\/(etc|boot|dev\/sd|dev\/nvme|dev\/vd)/, "write over system files"],
  [/:\(\)\s*\{/, "overload the server"],
];

// rm on one file is everyday; rm on several, a folder, or a pattern deletes many.
function manyDeleted(command: string): boolean {
  for (const part of command.split(/[;&|\n()]+/)) {
    const words = part.trim().split(/\s+/);
    const at = words.findIndex((w) => /^(\S*[/])?(rm|unlink|rmdir)$/.test(w));
    if (at < 0) continue;
    if (words.slice(0, at).some((w) => /^(\S*[/])?xargs$/.test(w))) return true;
    let paths = 0;
    for (const w of words.slice(at + 1)) {
      if (/^--recursive$/.test(w) || /^-[a-zA-Z]*[rR]/.test(w)) return true;
      if (w.startsWith("-") || w === "") continue;
      if (/[*?{]/.test(w) || ["/", "~", ".", "..", "~/", "./"].includes(w)) return true;
      paths += 1;
    }
    if (paths > 1) return true;
  }
  return false;
}

export function riskOf(command: string): string {
  if (manyDeleted(command)) return "delete many files or folders";
  for (const [re, words] of RISKY) if (re.test(command)) return words;
  return "";
}
