// Runs in the visitor's browser, on the one-time check's code page. When the text with the
// code arrives, phones that can (Chrome on Android) offer to fill it in with one tap, and the
// form is sent straight away. Others (iPhones) suggest the code above the keyboard instead.
type CodeGetter = { get(options: unknown): Promise<{ code?: string } | null> };

(() => {
  const box = document.querySelector<HTMLInputElement>("input[autocomplete='one-time-code']");
  if (box === null || !("OTPCredential" in window)) return;
  const getter = navigator.credentials as unknown as CodeGetter;
  getter
    .get({ otp: { transport: ["sms"] } })
    .then((otp) => {
      if (otp?.code === undefined || otp.code === "") return;
      box.value = otp.code;
      box.form?.submit();
    })
    .catch(() => undefined);
})();
