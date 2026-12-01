import { FormEvent, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { AlertTriangle, ArrowLeft, CheckCircle2, Package, Clock, Database, RefreshCw, ShieldCheck, ShoppingBag, Trash2, Truck, Wallet } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { formatBangladeshDateTime } from "@/lib/time";
import { toast } from "sonner";

const statusOptions = [
  ["confirmation_pending", "Confirmation pending"],
  ["confirmed", "Confirmed"],
  ["processing", "Processing"],
  ["shipped", "Shipped"],
  ["delivered", "Delivered"],
  ["cancelled", "Cancelled — customer / invalid info"],
] as const;

type StatusValue = (typeof statusOptions)[number][0];

function statusClasses(status: StatusValue) {
  if (status === "cancelled") return "bg-[#fdecea] text-[#b9382d]";
  if (status === "delivered") return "bg-[#168568] text-white";
  if (["processing", "shipped", "confirmed"].includes(status)) return "bg-[#ecf8f2] text-[#0f6b53]";
  return "bg-[#fdf6e7] text-[#8a5a0b]";
}

function statusLabel(status: string) {
  return statusOptions.find(([value]) => value === status)?.[1] ?? status;
}

export default function AdminOrders() {
  const { user, loading } = useAuth();
  const utils = trpc.useUtils();
  const [adminId, setAdminId] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<StatusValue>("processing");
  const credentialConfiguration = trpc.auth.adminCredentialConfiguration.useQuery(undefined, { enabled: !user });
  const orders = trpc.orders.adminList.useQuery(undefined, { enabled: Boolean(user && user.role === "admin") });

  const refreshOrders = async () => {
    await utils.orders.adminList.invalidate();
  };

  const updateStatus = trpc.orders.adminUpdateStatus.useMutation({
    onSuccess: async () => { await refreshOrders(); toast.success("Order status updated and synchronized."); },
    onError: () => toast.error("The order status could not be updated."),
  });
  const bookParcel = trpc.orders.adminBookParcel.useMutation({
    onSuccess: async ({ order, trackingCode }) => { await refreshOrders(); toast.success(`Parcel booked for ${order.orderId}. Tracking code: ${trackingCode}. Order moved to Processing.`); },
    onError: error => toast.error(error.message || "The parcel could not be booked."),
  });
  const bulkUpdateStatus = trpc.orders.adminBulkUpdateStatus.useMutation({
    onSuccess: async (_orders, variables) => {
      await refreshOrders();
      setSelectedIds([]);
      toast.success(`${variables.orderIds.length} order${variables.orderIds.length === 1 ? "" : "s"} updated and synchronized.`);
    },
    onError: () => toast.error("The selected order statuses could not be updated."),
  });
  const retrySheet = trpc.orders.adminRetrySheetSync.useMutation({
    onSuccess: async () => { await refreshOrders(); toast.success("Sheet synchronization retried."); },
    onError: () => toast.error("The sheet synchronization failed."),
  });
  const deleteOrder = trpc.orders.adminDeleteOrder.useMutation({
    onSuccess: async ({ orderId, sheetRowRemoved }) => {
      await refreshOrders();
      setSelectedIds(current => current.filter(id => id !== orderId));
      toast.success(sheetRowRemoved ? `Order ${orderId} and its Sheet1 row were deleted.` : `Order ${orderId} was deleted; no Sheet1 row was found.`);
    },
    onError: () => toast.error("The order was not deleted. Its customer record remains protected."),
  });
  const bulkDelete = trpc.orders.adminBulkDeleteOrders.useMutation({
    onSuccess: async ({ deletedOrderIds }) => {
      await refreshOrders();
      setSelectedIds([]);
      toast.success(`${deletedOrderIds.length} selected order${deletedOrderIds.length === 1 ? "" : "s"} deleted.`);
    },
    onError: () => toast.error("The selected orders were not deleted. Existing customer records remain protected."),
  });
  const credentialLogin = trpc.auth.adminCredentialLogin.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      toast.success("Admin access granted.");
    },
    onError: () => toast.error("The administrator ID or password is incorrect."),
  });

  const submitCredentialLogin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    credentialLogin.mutate({ id: adminId, password: adminPassword });
  };

  const toggleOrder = (orderId: string) => {
    setSelectedIds(current => current.includes(orderId) ? current.filter(id => id !== orderId) : [...current, orderId]);
  };

  const toggleAll = () => {
    const visibleIds = orders.data?.map(order => order.orderId) ?? [];
    setSelectedIds(current => current.length === visibleIds.length ? [] : visibleIds);
  };

  const confirmDeletion = (orderId: string) => {
    if (window.confirm(`Delete ${orderId}? This permanently removes the order and its matching Sheet1 row.`)) {
      deleteOrder.mutate({ orderId });
    }
  };

  const confirmBulkDeletion = () => {
    if (selectedIds.length && window.confirm(`Delete ${selectedIds.length} selected orders? This permanently removes the selected records and their matching Sheet1 rows.`)) {
      bulkDelete.mutate({ orderIds: selectedIds });
    }
  };

  const inputClass = "mt-2 w-full rounded-xl border-2 border-[#e0eee7] bg-white px-4 py-3 text-[16px] text-[#10322a] outline-none transition placeholder:text-[#6d8078] focus:border-[#168568] focus:shadow-[0_0_0_4px_rgba(22,133,104,.12)] disabled:cursor-not-allowed disabled:opacity-50";
  const selectClass = "rounded-lg border-2 border-[#e0eee7] bg-white px-3 py-2 text-[14px] font-semibold text-[#10322a] outline-none transition focus:border-[#168568] disabled:opacity-50";

  if (loading) return <div className="min-h-screen bg-[#f5fbf8]" />;
  if (!user) return (
    <main className="hero-bg flex min-h-screen items-center justify-center p-5 text-[#10322a]">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <AdminBrand />
        <span className="eyebrow mt-7"><ShieldCheck className="h-4 w-4" /> Private order desk</span>
        <h1 className="mt-3 font-display text-[28px] font-extrabold leading-tight sm:text-[32px]">Administrator sign-in</h1>
        <p className="mt-2 text-[15px] leading-7 text-[#3d544b]">Enter the private administrator credentials to manage customer orders.</p>
        {credentialConfiguration.data && !credentialConfiguration.data.configured && (
          <div className="mt-5 rounded-xl border border-[#e7a748]/40 bg-[#fdf6e7] p-4 text-[14px] leading-6 text-[#6b4a0e]">
            Local credentials are not configured. Create <code className="rounded bg-white px-1.5 py-0.5">.env.local</code> in the project root, set both admin values, then restart <code className="rounded bg-white px-1.5 py-0.5">pnpm dev</code>.
          </div>
        )}
        <form onSubmit={submitCredentialLogin} className="mt-6 space-y-4">
          <label className="block text-[15px] font-bold">Administrator ID<input value={adminId} onChange={event => setAdminId(event.target.value)} autoComplete="username" required disabled={credentialConfiguration.data?.configured === false} className={inputClass} /></label>
          <label className="block text-[15px] font-bold">Password<input value={adminPassword} onChange={event => setAdminPassword(event.target.value)} type="password" autoComplete="current-password" required disabled={credentialConfiguration.data?.configured === false} className={inputClass} /></label>
          <button type="submit" disabled={credentialLogin.isPending || credentialConfiguration.data?.configured === false} className="btn-primary w-full disabled:cursor-wait disabled:opacity-70">{credentialLogin.isPending ? "Checking access…" : "Open admin panel"}</button>
        </form>
        <a href="/" className="mt-5 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0f6b53] hover:underline"><ArrowLeft className="h-4 w-4" /> Back to storefront</a>
      </div>
    </main>
  );
  if (user.role !== "admin") return (
    <main className="hero-bg flex min-h-screen items-center justify-center p-5 text-[#10322a]">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <AdminBrand />
        <div className="mt-7 flex h-12 w-12 items-center justify-center rounded-full bg-[#fdecea]"><AlertTriangle className="h-6 w-6 text-[#b9382d]" /></div>
        <h1 className="mt-4 font-display text-[28px] font-extrabold">Owner access only</h1>
        <p className="mt-2 text-[15px] leading-7 text-[#3d544b]">This orders dashboard is limited to the project owner.</p>
        <a href="/" className="btn-ghost mt-6"><ArrowLeft className="h-4 w-4" /> Back to storefront</a>
      </div>
    </main>
  );

  const visibleOrders = orders.data ?? [];
  const allSelected = visibleOrders.length > 0 && selectedIds.length === visibleOrders.length;
  const isWorking = updateStatus.isPending || bookParcel.isPending || bulkUpdateStatus.isPending || deleteOrder.isPending || bulkDelete.isPending;
  const activeOrders = visibleOrders.filter(order => order.status !== "cancelled");
  const stats = [
    { icon: ShoppingBag, label: "Total orders", value: visibleOrders.length.toLocaleString("en-BD") },
    { icon: Clock, label: "Awaiting confirmation", value: visibleOrders.filter(order => order.status === "confirmation_pending").length.toLocaleString("en-BD") },
    { icon: Truck, label: "Shipped / delivered", value: visibleOrders.filter(order => order.status === "shipped" || order.status === "delivered").length.toLocaleString("en-BD") },
    { icon: Wallet, label: "Revenue (excl. cancelled)", value: `৳${activeOrders.reduce((sum, order) => sum + order.total, 0).toLocaleString("en-BD")}` },
  ];

  return (
    <DashboardLayout>
      <div className="min-h-[calc(100vh-2rem)] rounded-2xl bg-[#f5fbf8] p-4 text-[#10322a] sm:p-8">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="eyebrow"><ShieldCheck className="h-4 w-4" /> Owner access verified</span>
              <h1 className="mt-3 font-display text-[30px] font-extrabold leading-tight sm:text-[40px]">Orders</h1>
              <p className="mt-1 max-w-xl text-[15px] leading-7 text-[#3d544b]">Select multiple orders to update their status or remove them together.</p>
            </div>
            <button type="button" onClick={() => refreshOrders()} disabled={orders.isFetching} className="btn-ghost !py-2.5 !text-[15px] disabled:opacity-60">
              <RefreshCw className={`h-4 w-4 text-[#168568] ${orders.isFetching ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>

          {orders.data && (
            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map(({ icon: Icon, label, value }) => (
                <div key={label} className="card flex items-center gap-3 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ecf8f2] text-[#168568]"><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0">
                    <span className="block font-display text-[22px] font-extrabold leading-tight">{value}</span>
                    <span className="block text-[13px] leading-5 text-[#4f635b]">{label}</span>
                  </span>
                </div>
              ))}
            </div>
          )}

          {selectedIds.length > 0 && (
            <section className="mt-6 flex flex-col gap-3 rounded-2xl border-2 border-[#168568]/30 bg-white p-4 shadow-[0_10px_30px_-12px_rgba(16,50,42,.2)] sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[15px] font-bold text-[#0f6b53]">{selectedIds.length} order{selectedIds.length === 1 ? "" : "s"} selected</p>
              <div className="flex flex-wrap gap-2">
                <select aria-label="Bulk order status" value={bulkStatus} disabled={isWorking} onChange={event => setBulkStatus(event.target.value as StatusValue)} className={selectClass}>{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                <button type="button" disabled={isWorking} onClick={() => bulkUpdateStatus.mutate({ orderIds: selectedIds, status: bulkStatus })} className="rounded-lg bg-[#168568] px-4 py-2 text-[14px] font-bold text-white transition hover:bg-[#0f6b53] disabled:opacity-50">Set status</button>
                <button type="button" disabled={isWorking} onClick={confirmBulkDeletion} className="rounded-lg border-2 border-[#e3a29b] px-4 py-2 text-[14px] font-bold text-[#b9382d] transition hover:bg-[#fdecea] disabled:opacity-50">Delete selected</button>
              </div>
            </section>
          )}

          {orders.isLoading && (
            <div className="flex items-center gap-3 py-12 text-[15px] text-[#3d544b]"><span className="h-6 w-6 animate-spin rounded-full border-[3px] border-[#168568]/25 border-t-[#168568]" /> Loading orders…</div>
          )}
          {orders.error && <div className="mt-6 rounded-xl border border-[#e3a29b] bg-[#fdecea] p-5 text-[15px] text-[#8a2a21]">Orders could not be loaded. Only the configured owner account can access this page.</div>}
          {orders.data && (
            <div className="card mt-6 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-left text-[14px]">
                  <thead className="border-b border-[#e0eee7] bg-[#f5fbf8] text-[13px] font-bold text-[#3d544b]">
                    <tr>
                      <th className="w-12 px-4 py-3.5"><input aria-label="Select all displayed orders" type="checkbox" checked={allSelected} onChange={toggleAll} className="h-4 w-4 accent-[#168568]" /></th>
                      <th className="px-4 py-3.5">Order</th>
                      <th className="px-4 py-3.5">Customer</th>
                      <th className="px-4 py-3.5">Delivery</th>
                      <th className="px-4 py-3.5">Total</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Sheet</th>
                      <th className="px-4 py-3.5">Placed (BDT)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleOrders.map(order => {
                      const selected = selectedIds.includes(order.orderId);
                      const email = order.email || (order as any).customerEmail;
                      return (
                        <tr key={order.orderId} className={`border-b border-[#eef5f1] align-top transition last:border-b-0 ${selected ? "bg-[#ecf8f2]" : "hover:bg-[#fafdfb]"}`}>
                          <td className="px-4 py-4"><input aria-label={`Select ${order.orderId}`} type="checkbox" checked={selected} onChange={() => toggleOrder(order.orderId)} className="h-4 w-4 accent-[#168568]" /></td>
                          <td className="px-4 py-4">
                            <p className="font-display text-[15px] font-extrabold text-[#10322a]">#{order.orderId}</p>
                            <p className="mt-1 text-[13px] text-[#4f635b]">{order.paymentMethod === "bkash" ? "bKash" : "COD"} · {order.paymentStatus}</p>
                            <button type="button" disabled={isWorking} onClick={() => confirmDeletion(order.orderId)} className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#e3a29b] px-2.5 py-1.5 text-[13px] font-semibold text-[#b9382d] transition hover:bg-[#fdecea] disabled:cursor-wait disabled:opacity-60"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                          </td>
                          <td className="px-4 py-4">
                            <p className="font-semibold text-[#10322a]">{order.fullName}</p>
                            <a href={`tel:${order.phone}`} className="mt-1 block text-[13px] font-medium text-[#0f6b53] hover:underline">{order.phone}</a>
                            {email && <a href={`mailto:${email}`} className="mt-0.5 block text-[13px] text-[#0f6b53] hover:underline">{email}</a>}
                            <p className="mt-1 max-w-[240px] text-[13px] leading-5 text-[#4f635b]">{order.address}</p>
                          </td>
                          <td className="px-4 py-4 text-[13px] leading-6 text-[#3d544b]">{order.deliveryLocation === "dhaka" ? "Inside Dhaka" : "Outside Dhaka"}<br />{order.quantity} cop{order.quantity > 1 ? "ies" : "y"}</td>
                          <td className="px-4 py-4 font-display text-[16px] font-extrabold text-[#168568]">৳{order.total.toLocaleString("en-BD")}</td>
                          <td className="px-4 py-4">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-[12px] font-bold ${statusClasses(order.status as StatusValue)}`}>{statusLabel(order.status)}</span>
                            <select aria-label={`Status for ${order.orderId}`} value={order.status} disabled={isWorking} onChange={event => updateStatus.mutate({ orderId: order.orderId, status: event.target.value as StatusValue })} className={`mt-2.5 block ${selectClass}`}>{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                            {order.status === "confirmation_pending" && (
                              <button type="button" disabled={isWorking} onClick={() => bookParcel.mutate({ orderId: order.orderId })} className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#168568] px-3 py-1.5 text-[13px] font-bold text-white transition hover:bg-[#0f6b53] disabled:cursor-wait disabled:opacity-60"><Package className="h-3.5 w-3.5" /> {bookParcel.isPending && bookParcel.variables?.orderId === order.orderId ? "Booking…" : "Book parcel"}</button>
                            )}
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex items-center gap-1.5 text-[13px]">
                              <span className={order.sheetSyncState === "synced" ? "text-[#168568]" : order.sheetSyncState === "failed" ? "text-[#b9382d]" : "text-[#b7791f]"}>{order.sheetSyncState === "synced" ? <CheckCircle2 className="h-4 w-4" /> : <Database className="h-4 w-4" />}</span>
                              <span className="capitalize text-[#3d544b]">{order.sheetSyncState}</span>
                            </div>
                            {order.sheetSyncState === "failed" && <button type="button" onClick={() => retrySheet.mutate({ orderId: order.orderId })} className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-[#0f6b53] hover:underline"><RefreshCw className="h-3.5 w-3.5" /> Retry</button>}
                          </td>
                          <td className="px-4 py-4 text-[13px] text-[#4f635b]">{formatBangladeshDateTime(order.createdAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {visibleOrders.length === 0 && (
                <div className="flex flex-col items-center gap-3 p-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ecf8f2] text-[#168568]"><ShoppingBag className="h-6 w-6" /></span>
                  <p className="text-[15px] text-[#4f635b]">No orders have been placed yet.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

function AdminBrand() {
  return (
    <a href="/" className="flex w-fit items-center gap-2" aria-label="Curio storefront">
      <img src="/images/logo.png" alt="" className="h-9 w-8 object-contain" />
      <span className="font-display text-[24px] font-extrabold leading-none tracking-[-.04em] text-[#10322a]">Curio</span>
      <span className="ml-1 rounded-full bg-[#ecf8f2] px-2.5 py-0.5 text-[12px] font-bold text-[#0f6b53]">Admin</span>
    </a>
  );
}
