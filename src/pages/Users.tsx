import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Copy,
  Fingerprint,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  UserPlus,
  UserRound,
  UserRoundX,
} from "lucide-react";

type UserRow = {
  _id: Id<"users">;
  username: string | null;
  name: string | null;
  email: string | null;
  role: string;
  disabled: boolean;
  isAnonymous: boolean;
  hasPassword: boolean;
  createdAt: number | null;
  createdBy: string | null;
  permissions: {
    canSearch: boolean;
    canReports: boolean;
    canAuction: boolean;
    canInventory: boolean;
  };
};

function deviceTypeLabel(device: string | null) {
  return device === "multiDevice" ? ("bioDeviceMulti" as const) : ("bioDeviceSingle" as const);
}

function Users() {
  const { t, dir } = useI18n();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const users = useQuery(api.usersAdmin.listUsers, isAdmin ? {} : "skip");

  const createUser = useMutation(api.usersAdmin.createUser);
  const adminResetPassword = useMutation(api.usersAdmin.adminResetPassword);
  const setDisabled = useMutation(api.usersAdmin.setDisabled);
  const updatePermissions = useMutation(api.usersAdmin.updatePermissions);
  const deleteUser = useMutation(api.usersAdmin.deleteUser);
  const createEnrollCode = useMutation(api.webauthn.createEnrollCode);
  const removeCredential = useMutation(api.webauthn.deleteCredential);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newRole, setNewRole] = useState<"admin" | "agent">("agent");

  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);

  const [bioTarget, setBioTarget] = useState<UserRow | null>(null);
  const [bioCode, setBioCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const bioCreds = useQuery(
    api.webauthn.listCredentials,
    bioTarget ? { userId: bioTarget._id } : "skip",
  );

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col" dir={dir}>
        <AppHeader />
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
          <ShieldCheck className="size-10 text-muted-foreground" />
          <h1 className="text-xl font-semibold">{t("usersForbiddenTitle")}</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            {t("usersForbiddenText")}
          </p>
        </main>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const username = String(fd.get("username") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    const name = String(fd.get("name") ?? "").trim();
    const perms = {
      canSearch: fd.get("canSearch") === "on",
      canReports: fd.get("canReports") === "on",
      canAuction: fd.get("canAuction") === "on",
      canInventory: fd.get("canInventory") === "on",
    };
    setCreating(true);
    try {
      await createUser({
        username,
        password,
        name: name || undefined,
        role: newRole,
        permissions: perms,
      });
      toast.success(t("userCreated"));
      setCreateOpen(false);
      setNewRole("agent");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget || newPassword.length < 4) return;
    setResetting(true);
    try {
      await adminResetPassword({ userId: resetTarget._id, newPassword });
      toast.success(t("passwordChanged"));
      setResetTarget(null);
      setNewPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setResetting(false);
    }
  };

  const handleToggleDisabled = async (u: UserRow) => {
    try {
      await setDisabled({ userId: u._id, disabled: !u.disabled });
      toast.success(t("accountUpdated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleDelete = async (u: UserRow) => {
    if (!window.confirm(t("confirmDeleteUser"))) return;
    try {
      await deleteUser({ userId: u._id });
      toast.success(t("deleted"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handlePermissionToggle = async (
    u: UserRow,
    key: keyof UserRow["permissions"],
    value: boolean,
  ) => {
    try {
      await updatePermissions({
        userId: u._id,
        permissions: { ...u.permissions, [key]: value },
      });
      toast.success(t("permissionsUpdated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleGenerateCode = async (u: UserRow) => {
    setBioBusy(true);
    try {
      const result = await createEnrollCode({ userId: u._id });
      setBioCode(result);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBioBusy(false);
    }
  };

  const handleRevokeCredential = async (credentialId: string) => {
    if (!window.confirm(t("confirmRevokeCredential"))) return;
    try {
      await removeCredential({ credentialId });
      toast.success(t("credentialRevoked"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const permLabels = {
    canSearch: t("permSearch"),
    canReports: t("permReports"),
    canAuction: t("permAuction"),
    canInventory: t("permInventory"),
  } as const;
  const permKeys = Object.keys(permLabels) as Array<
    keyof UserRow["permissions"]
  >;

  return (
    <div className="flex min-h-screen flex-col" dir={dir}>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {t("usersTitle")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("usersSub")}
            </p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus className="me-2 size-4" />
            {t("newUser")}
          </Button>
        </div>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle className="text-base">{t("thPermissions")}</CardTitle>
            <CardDescription>{t("roleAgentDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("thUsername")}</TableHead>
                  <TableHead>{t("thRole")}</TableHead>
                  {permKeys.map((k) => (
                    <TableHead key={k} className="text-center">
                      {permLabels[k]}
                    </TableHead>
                  ))}
                  <TableHead>{t("thState")}</TableHead>
                  <TableHead className="text-end">{t("thActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(users ?? []).map((u) => (
                  <TableRow key={u._id}>
                    <TableCell>
                      <div className="font-medium">{u.username ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {u.name ?? u.email ?? ""}
                        {u._id === user?._id ? ` · ${t("you")}` : ""}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={u.role === "admin" ? "default" : "secondary"}
                      >
                        {u.role === "admin" ? t("adminBadge") : t("agentBadge")}
                      </Badge>
                    </TableCell>
                    {u.role === "admin" ? (
                      <TableCell colSpan={permKeys.length} className="text-center">
                        <span className="text-xs text-muted-foreground">
                          {t("permAll")}
                        </span>
                      </TableCell>
                    ) : (
                      permKeys.map((k) => (
                        <TableCell key={k} className="text-center">
                          <Switch
                            checked={u.permissions[k]}
                            onCheckedChange={(v) =>
                              handlePermissionToggle(u, k, v)
                            }
                            aria-label={permLabels[k]}
                          />
                        </TableCell>
                      ))
                    )}
                    <TableCell>
                      {u.disabled ? (
                        <Badge variant="destructive">
                          {t("accountDisabled")}
                        </Badge>
                      ) : u.hasPassword ? (
                        <Badge variant="outline">{t("accountActive")}</Badge>
                      ) : (
                        <Badge variant="outline">{t("accountNoLogin")}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t("bioActionTitle")}
                          onClick={() => {
                            setBioTarget(u);
                            setBioCode(null);
                          }}
                        >
                          <Fingerprint className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t("resetPasswordTitle")}
                          onClick={() => {
                            setResetTarget(u);
                            setNewPassword("");
                          }}
                        >
                          <KeyRound className="size-4" />
                        </Button>
                        {u._id !== user?._id && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              title={
                                u.disabled
                                  ? t("accountActive")
                                  : t("accountDisabled")
                              }
                              onClick={() => handleToggleDisabled(u)}
                            >
                              {u.disabled ? (
                                <UserRound className="size-4" />
                              ) : (
                                <UserRoundX className="size-4" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive"
                              title={t("deleteItem")}
                              onClick={() => handleDelete(u)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>

      {/* Dialog : création d'utilisateur */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t("newUser")}</DialogTitle>
            <DialogDescription>{t("newUserDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="username">{t("fUsername")}</Label>
              <Input
                id="username"
                name="username"
                placeholder={t("fUsernamePh")}
                required
                autoComplete="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="name">{t("thName")}</Label>
              <Input id="name" name="name" placeholder="…" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">{t("fPassword")}</Label>
              <Input
                id="password"
                name="password"
                type="password"
                placeholder={t("fPasswordPh")}
                required
                minLength={4}
                autoComplete="new-password"
              />
            </div>
            <div className="grid gap-2">
              <Label>{t("fRole")}</Label>
              <Select
                value={newRole}
                onValueChange={(v) => setNewRole(v as "admin" | "agent")}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("roleSelect")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="agent">{t("agentBadge")}</SelectItem>
                  <SelectItem value="admin">{t("adminBadge")}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {newRole === "admin" ? t("roleAdminDesc") : t("roleAgentDesc")}
              </p>
            </div>
            {newRole === "agent" && (
              <div className="grid gap-2 rounded-lg border border-border/60 p-3">
                <p className="text-sm font-medium">{t("thPermissions")}</p>
                {(
                  [
                    ["canSearch", t("permSearch")],
                    ["canReports", t("permReports")],
                    ["canAuction", t("permAuction")],
                    ["canInventory", t("permInventory")],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      name={key}
                      defaultChecked
                      className="size-4 accent-[var(--primary)]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? (
                  <Loader2 className="me-2 size-4 animate-spin" />
                ) : (
                  <UserPlus className="me-2 size-4" />
                )}
                {t("createUser")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog : biométrie (enrôlement empreinte) */}
      <Dialog
        open={bioTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setBioTarget(null);
            setBioCode(null);
          }
        }}
      >
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Fingerprint className="size-5 text-primary" />
              {t("biometricTitle")} — {bioTarget?.username ?? ""}
            </DialogTitle>
            <DialogDescription>{t("biometricEnrollDesc")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 rounded-lg border border-border/60 p-3">
            {bioCode ? (
              <div className="text-center">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("biometricCodeLabel")}
                </p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.35em] text-primary">
                  {bioCode.code}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t("biometricExpiresAt")} {" "}
                  {new Date(bioCode.expiresAt).toLocaleTimeString(
                    dir === "rtl" ? "ar-TN" : "fr-FR",
                    { hour: "2-digit", minute: "2-digit" },
                  )}
                </p>
              </div>
            ) : (
              <Button
                onClick={() => bioTarget && handleGenerateCode(bioTarget)}
                disabled={bioBusy}
              >
                {bioBusy ? (
                  <Loader2 className="me-2 size-4 animate-spin" />
                ) : (
                  <Fingerprint className="me-2 size-4" />
                )}
                {t("biometricGenCode")}
              </Button>
            )}
            {bioCode && (
              <>
                <div className="rounded-md bg-muted p-2 text-xs">
                  <p className="font-medium">{t("biometricStepsTitle")}</p>
                  <ol className="mt-1 list-inside list-decimal space-y-0.5 text-muted-foreground">
                    <li>{t("biometricStep1")}</li>
                    <li>{t("biometricStep2")}</li>
                    <li className="break-all">
                      {t("biometricStep3")}{" "}
                      <code className="font-mono text-[11px]">
                        {`${window.location.origin}/enroll?code=${bioCode.code}`}
                      </code>
                    </li>
                  </ol>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(
                        `${window.location.origin}/enroll?code=${bioCode.code}`,
                      )
                      .then(() => toast.success(t("copied")));
                  }}
                >
                  <Copy className="me-2 size-4" />
                  {t("copyEnrollLink")}
                </Button>
              </>
            )}
          </div>

          <div className="grid gap-2">
            <p className="text-sm font-medium">{t("biometricCredentials")}</p>
            {bioCreds === undefined ? (
              <p className="text-xs text-muted-foreground">…</p>
            ) : bioCreds.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t("biometricNoCreds")}
              </p>
            ) : (
              bioCreds.map((c) => (
                <div
                  key={c._id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {c.credentialId.slice(0, 20)}…
                    </p>
                    <p>
                      {new Date(c.createdAt).toLocaleDateString(
                        dir === "rtl" ? "ar-TN" : "fr-FR",
                      )}
                      {" · "}
                      {t(deviceTypeLabel(c.deviceType))}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    title={t("revoke")}
                    onClick={() => handleRevokeCredential(c.credentialId)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog : changement de mot de passe */}
      <Dialog
        open={resetTarget !== null}
        onOpenChange={(open) => !open && setResetTarget(null)}
      >
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{t("resetPasswordTitle")}</DialogTitle>
            <DialogDescription>
              {t("resetPasswordDesc")} —{" "}
              <span className="font-medium">
                {resetTarget?.username ?? ""}
              </span>
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="newPassword">{t("resetPassword")}</Label>
            <Input
              id="newPassword"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t("fPasswordPh")}
              minLength={4}
              autoComplete="new-password"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetTarget(null)}>
              {t("cancel")}
            </Button>
            <Button
              onClick={handleResetPassword}
              disabled={resetting || newPassword.length < 4}
            >
              {resetting ? (
                <Loader2 className="me-2 size-4 animate-spin" />
              ) : (
                <KeyRound className="me-2 size-4" />
              )}
              {t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default Users;
