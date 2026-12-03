// Публічні дані проєкту Supabase — їх можна викладати: доступ до даних обмежують правила RLS
// (supabase/schema.sql), а не секретність ключа.
export const supabaseConfig = {
  url: 'https://yxbpobiipcdazwnshime.supabase.co',
  anonKey: 'sb_publishable_JD-Im8Jx4D6SZypWwMX7JQ_EIoP7uCH',
  // Вхід кодом і скидання пароля: листи з 6-значним кодом ідуть через власний SMTP (Brevo) у Supabase Auth,
  // шаблони «Magic link» і «Reset password» містять {{ .Token }}. false — ці кнопки ховаються.
  emailCodes: true,
  // Публічний VAPID-ключ для push (README → «Чати й push»). Порожній — кнопка push показує «не налаштовано».
  vapidPublicKey: 'BPfjESHCj7ps7p0hWE3MfvPTqyrHbxqHJlxFNGY_aHKOJcOj8b0GA2Lsyxi0LKS_yNl8Updu-ViF33zFPHBkhs0',
};
