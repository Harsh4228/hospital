import type { Request } from 'express';
import { authed } from '../../common/request-context.ts';
import { idParams, validate } from '../../common/validate.ts';
import {
  changePasswordBody,
  createUserBody,
  listUsersQuery,
  loginBody,
  resetPasswordBody,
  sessionParams,
  updateRolePermissionsBody,
  userSessionParams,
  updateUserBody,
} from './auth.schemas.ts';
import { authService } from './auth.service.ts';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './cookies.ts';
import { rolesService } from './roles.service.ts';
import { usersService } from './users.service.ts';

// Web app sends the refresh token as a cookie; mobile clients send it in the body.
function refreshTokenFrom(req: Request): string | undefined {
  const fromBody = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
  return (req.cookies?.[REFRESH_COOKIE] as string | undefined) ?? fromBody;
}

export const authController = {
  login: validate({ body: loginBody }, async (req, res) => {
    const session = await authService.login(req.ctx, req.valid.body);
    setAuthCookies(res, session);
    res.json({ data: { accessToken: session.accessToken, refreshToken: session.refreshToken, sessionExpiresAt: session.sessionExpiresAt } });
  }),

  refresh: validate({}, async (req, res) => {
    try {
      const session = await authService.refresh(req.ctx, refreshTokenFrom(req));
      setAuthCookies(res, session);
      res.json({ data: { accessToken: session.accessToken, refreshToken: session.refreshToken, sessionExpiresAt: session.sessionExpiresAt } });
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  }),

  logout: validate({}, async (req, res) => {
    await authService.logout(req.ctx, refreshTokenFrom(req));
    clearAuthCookies(res);
    res.status(204).end();
  }),

  me: validate({}, async (req, res) => {
    res.json({ data: await authService.me(authed(req.ctx)) });
  }),

  changePassword: validate({ body: changePasswordBody }, async (req, res) => {
    await authService.changePassword(authed(req.ctx), req.valid.body, refreshTokenFrom(req));
    res.status(204).end();
  }),

  // ---- Users ----

  listUsers: validate({ query: listUsersQuery }, async (req, res) => {
    res.json(await usersService.list(authed(req.ctx), req.valid.query));
  }),

  getUser: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await usersService.get(authed(req.ctx), req.valid.params.id) });
  }),

  createUser: validate({ body: createUserBody }, async (req, res) => {
    res.status(201).json({ data: await usersService.create(authed(req.ctx), req.valid.body) });
  }),

  updateUser: validate({ params: idParams, body: updateUserBody }, async (req, res) => {
    res.json({ data: await usersService.update(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  // Returns { temporaryPassword } only when the API generated it.
  resetPassword: validate({ params: idParams, body: resetPasswordBody }, async (req, res) => {
    res.json({ data: await usersService.resetPassword(authed(req.ctx), req.valid.params.id, req.valid.body.temporaryPassword) });
  }),

  unlockUser: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await usersService.unlock(authed(req.ctx), req.valid.params.id) });
  }),

  listUserSessions: validate({ params: idParams }, async (req, res) => {
    res.json(await usersService.listSessions(authed(req.ctx), req.valid.params.id));
  }),

  endUserSession: validate({ params: userSessionParams }, async (req, res) => {
    await usersService.endSession(authed(req.ctx), req.valid.params.id, req.valid.params.sessionId);
    res.status(204).end();
  }),

  endAllUserSessions: validate({ params: idParams }, async (req, res) => {
    await usersService.endAllSessions(authed(req.ctx), req.valid.params.id);
    res.status(204).end();
  }),

  // ---- Own sessions ----

  mySessions: validate({}, async (req, res) => {
    res.json(await authService.mySessions(authed(req.ctx)));
  }),

  endMySession: validate({ params: sessionParams }, async (req, res) => {
    await authService.endMySession(authed(req.ctx), req.valid.params.sessionId);
    res.status(204).end();
  }),

  endMyOtherSessions: validate({}, async (req, res) => {
    await authService.endMyOtherSessions(authed(req.ctx));
    res.status(204).end();
  }),

  // ---- Roles ----

  listRoles: validate({}, async (req, res) => {
    res.json(await rolesService.list(authed(req.ctx)));
  }),

  listPermissions: validate({}, async (_req, res) => {
    res.json(rolesService.listPermissions());
  }),

  updateRolePermissions: validate({ params: idParams, body: updateRolePermissionsBody }, async (req, res) => {
    res.json({ data: await rolesService.updatePermissions(authed(req.ctx), req.valid.params.id, req.valid.body.permissions, req.valid.body.version) });
  }),
};
