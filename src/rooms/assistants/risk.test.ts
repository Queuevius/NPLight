import { test } from "node:test";
import assert from "node:assert/strict";
import { riskOf } from "./risk.ts";

test("everyday commands run with just Run", () => {
  for (const c of [
    "ls -la",
    "df -h",
    "rm notes.txt",
    "rm -f /tmp/one.lock",
    "systemctl status nginx",
    "docker ps",
    "git status",
    "cat /etc/os-release",
    "apt-get install -y htop",
    "mv a.txt b.txt",
    "kill 1234",
    "find . -name '*.log'",
    "echo hi > notes.txt",
    "uptime; free -m",
  ])
    assert.equal(riskOf(c), "", c);
});

test("risky commands need the password", () => {
  for (const c of [
    "rm -r old",
    "rm -rf /var/www",
    "sudo rm a.txt b.txt",
    "rm *.log",
    "cd logs && rm -R .",
    "ls | xargs rm",
    "find . -name '*.tmp' -delete",
    "find / -exec rm {} +",
    "sudo reboot",
    "shutdown -h now",
    "sudo systemctl stop nginx",
    "systemctl --now disable ssh",
    "pkill node",
    "kill -9 42",
    "docker rm -f web",
    "docker compose down",
    "docker system prune -af",
    "chmod -R 777 /srv",
    "mv *.txt old/",
    "git reset --hard HEAD~3",
    "git push origin main --force",
    "psql -c 'DROP TABLE posts'",
    "sudo apt-get -y purge nginx",
    "crontab -r",
    "ufw disable",
    "dd if=/dev/zero of=/dev/sda",
    "mkfs.ext4 /dev/sdb1",
    "echo x > /etc/passwd",
  ])
    assert.notEqual(riskOf(c), "", c);
});
