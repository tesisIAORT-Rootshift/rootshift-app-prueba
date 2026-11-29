const ROLES = Object.freeze({ STUDENT: 'estudiante', ADMIN: 'administrador' });
// Self-registration always yields this role.
const DEFAULT_ROLE = ROLES.STUDENT;

module.exports = { ROLES, DEFAULT_ROLE };
