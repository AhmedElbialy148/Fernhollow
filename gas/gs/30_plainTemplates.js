/** Plain-text fallback for the password reset email. */
function passwordResetText(passwordResetUrl) {
  return `Please open the following link to reset your password:\n${passwordResetUrl}\n\nBest regards,\n${BRAND_NAME}`;
}
