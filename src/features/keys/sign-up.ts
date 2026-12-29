// Getting a free seodata.dev key: email, then a 6-digit code, then the key.

import { explainError, requestCode, verifyCode } from "../../sources/seodata";
import { seodataKey } from "../../store/keys";
import { $ } from "../../ui/dom";

const step1 = $("signupStep1");
const step2 = $("signupStep2");
const email = $<HTMLInputElement>("signupEmail");
const code = $<HTMLInputElement>("signupCode");
const message = $("signupMsg");

function setStep(step: 1 | 2): void {
  step1.hidden = step !== 1;
  step2.hidden = step !== 2;
  email.required = step === 1;
  code.required = step === 2;
  (step === 1 ? email : code).focus();
}

async function sendCode(): Promise<void> {
  message.textContent = "Sending code…";
  await requestCode(email.value.trim());
  message.textContent = `Code sent to ${email.value.trim()}. It can take a minute to arrive.`;
  setStep(2);
}

async function getKey(): Promise<void> {
  if (!/^\d{6}$/.test(code.value.trim())) throw new Error("The code is 6 digits.");
  message.textContent = "Checking code…";
  const key = await verifyCode(email.value.trim(), code.value.trim());
  seodataKey.save(key, $<HTMLInputElement>("keyRemember").checked);
  message.className = "hint ok";
  message.textContent = "Done. Your key has been saved and will be used for lookups.";
  code.value = "";
  setStep(1);
}

export function initSignUp(): void {
  $("signupBack").addEventListener("click", () => {
    message.textContent = "";
    setStep(1);
  });
  $("signupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const buttons = $("signupForm").querySelectorAll("button");
    buttons.forEach((b) => (b.disabled = true));
    message.className = "hint";
    try {
      await (step1.hidden ? getKey() : sendCode());
    } catch (err) {
      message.className = "hint warn";
      message.textContent = explainError(err, !!seodataKey.value);
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  });
}
