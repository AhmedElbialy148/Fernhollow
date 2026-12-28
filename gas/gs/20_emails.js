function sendPasswordResetEmail(body) {
  const { email, passwordResetUrl } = body.data || {};
  if (!email || !email.includes('@') || !passwordResetUrl) {
    throw new Error('A valid email and passwordResetUrl are required');
  }

  const template = HtmlService.createTemplateFromFile('html/password-reset-email');
  template.email = email;
  template.passwordResetUrl = passwordResetUrl;

  GmailApp.sendEmail(email, `${BRAND_NAME} - Password Reset`, passwordResetText(passwordResetUrl), {
    htmlBody: template.evaluate().getContent(),
    name: BRAND_NAME,
  });
  return { success: true };
}
