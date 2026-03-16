import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
	LayoutDashboard,
	LogOut,
	MapPinned,
	Menu,
	PhilippinePeso,
	Shield,
	X,
} from "lucide-react";
import { auth } from "@/lib/firebase";
import { createPageUrl } from "@/utils";

const ADMIN_NAV_ITEMS = [
	{
		page: "AdminDashboard",
		label: "Overview",
		icon: LayoutDashboard,
	},
	{
		page: "AdminSlots",
		label: "Slot Management",
		icon: MapPinned,
	},
	{
		page: "AdminPropertyPricing",
		label: "Properties Pricing",
		icon: PhilippinePeso,
	},
];

export default function AdminLayout({ currentPageName, title, subtitle, children }) {
	const navigate = useNavigate();
	const [adminUser, setAdminUser] = useState(null);
	const [isCheckingAuth, setIsCheckingAuth] = useState(true);
	const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

	useEffect(() => {
		const unsubscribe = onAuthStateChanged(auth, (user) => {
			const validAdminUser = user && !user.isAnonymous ? user : null;
			setAdminUser(validAdminUser);
			setIsCheckingAuth(false);

			if (!validAdminUser) {
				navigate(createPageUrl("AdminLogin"), { replace: true });
			}
		});

		return unsubscribe;
	}, [navigate]);

	const activePage = useMemo(() => currentPageName ?? "AdminDashboard", [currentPageName]);

	const handleLogout = async () => {
		await signOut(auth);
		navigate(createPageUrl("AdminLogin"), { replace: true });
	};

	if (isCheckingAuth) {
		return (
			<div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center gap-4 px-4">
				<div className="w-10 h-10 border-4 border-green-900 border-t-emerald-400 rounded-full animate-spin" />
				<p className="text-sm text-slate-400 font-medium tracking-wide">Loading admin panel...</p>
			</div>
		);
	}

	return (
		<div className="min-h-screen bg-slate-100">
			<aside className="hidden lg:flex fixed inset-y-0 left-0 z-30 w-72 flex-col border-r border-slate-200 bg-white shadow-xl">
				<div className="px-6 py-6 border-b border-slate-100">
					<div className="flex items-center gap-3">
						<div className="w-10 h-10 rounded-xl bg-[#15803d]/15 flex items-center justify-center">
							<Shield className="w-5 h-5 text-[#15803d]" />
						</div>
						<div>
							<p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Admin Panel</p>
							<p className="text-sm font-bold text-slate-800">Vicmar Homes</p>
						</div>
					</div>
				</div>

				<nav className="flex-1 px-4 py-4 space-y-1.5">
					{ADMIN_NAV_ITEMS.map((item) => {
						const Icon = item.icon;
						const isActive = activePage === item.page;

						return (
							<Link
								key={item.page}
								to={createPageUrl(item.page)}
								className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
									isActive
										? "bg-[#15803d] text-white shadow"
										: "text-slate-600 hover:bg-slate-100 hover:text-slate-800"
								}`}
							>
								<Icon className="w-4 h-4" />
								{item.label}
							</Link>
						);
					})}
				</nav>

				<div className="border-t border-slate-100 px-4 py-4 space-y-3">
					<div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
						<p className="text-xs text-slate-400 uppercase tracking-wider">Signed in as</p>
						<p className="text-xs text-slate-700 font-semibold mt-1 break-all">{adminUser?.email}</p>
					</div>
					<button
						type="button"
						onClick={handleLogout}
						className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
					>
						<LogOut className="w-4 h-4" />
						Sign Out
					</button>
				</div>
			</aside>

			<div className="lg:pl-72">
				<header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
					<div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
						<div className="flex items-center gap-3">
							<button
								type="button"
								className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600"
								onClick={() => setIsMobileNavOpen((prev) => !prev)}
							>
								{isMobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
							</button>
							<div>
								<h1 className="text-lg font-bold text-slate-800">{title ?? "Admin"}</h1>
								{subtitle ? <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p> : null}
							</div>
						</div>
						<button
							type="button"
							onClick={handleLogout}
							className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600"
						>
							<LogOut className="w-3.5 h-3.5" />
							Logout
						</button>
					</div>

					{isMobileNavOpen ? (
						<div className="lg:hidden border-t border-slate-200 px-4 py-3 bg-white space-y-2">
							{ADMIN_NAV_ITEMS.map((item) => {
								const Icon = item.icon;
								const isActive = activePage === item.page;

								return (
									<Link
										key={item.page}
										to={createPageUrl(item.page)}
										onClick={() => setIsMobileNavOpen(false)}
										className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${
											isActive ? "bg-[#15803d] text-white" : "bg-slate-100 text-slate-700"
										}`}
									>
										<Icon className="w-4 h-4" />
										{item.label}
									</Link>
								);
							})}
						</div>
					) : null}
				</header>

				<main className="px-4 sm:px-6 py-6">{children}</main>
			</div>
		</div>
	);
}
