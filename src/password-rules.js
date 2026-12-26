const MIN_LENGTH = 8;
const MAX_LENGTH = 128;
const COMMON = ['password', 'password1', 'password123', '12345678', '123456789', 'qwertyuiop', 'iloveyou'];

function passwordProblem({ user, current, password, confirm }) {
  if (password.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters.`;
  if (password.length > MAX_LENGTH) return `Use at most ${MAX_LENGTH} characters.`;
  if (password !== confirm) return 'The new passwords do not match.';
  if (password === current) return 'Choose a password different from the current one.';
  if (COMMON.includes(password.toLowerCase()) || password.toLowerCase().includes(user.toLowerCase())) {
    return 'That password is too easy to guess.';
  }
  return null;
}

module.exports = { passwordProblem };
