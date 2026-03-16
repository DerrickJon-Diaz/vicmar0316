import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Search, Save } from "lucide-react";
import {
	getPropertiesForPricing,
	subscribeToPropertyPriceOverrides,
	updatePropertyUnitPriceRange,
} from "@/lib/propertyPriceService";

function formatPhp(value) {
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		maximumFractionDigits: 0,
	}).format(Number(value) || 0);
}

export default function PricingManagement() {
	const queryClient = useQueryClient();
	const [searchTerm, setSearchTerm] = useState("");
	const [draftPriceRanges, setDraftPriceRanges] = useState({});
	const [savingPropertyId, setSavingPropertyId] = useState("");
	const [actionError, setActionError] = useState("");
	const [successMessage, setSuccessMessage] = useState("");

	const {
		data: properties = [],
		isLoading,
		isError,
		error,
	} = useQuery({
		queryKey: ["admin-property-pricing"],
		queryFn: getPropertiesForPricing,
	});

	useEffect(() => {
		const unsubscribe = subscribeToPropertyPriceOverrides(
			() => {
				queryClient.invalidateQueries({ queryKey: ["admin-property-pricing"] });
				queryClient.invalidateQueries({ queryKey: ["properties-all"] });
				queryClient.invalidateQueries({ queryKey: ["properties-count"] });
				queryClient.invalidateQueries({ queryKey: ["property"] });
			},
			(saveError) => {
				console.error(saveError);
			},
		);

		return unsubscribe;
	}, [queryClient]);

	const filteredProperties = useMemo(() => {
		const normalizedSearch = searchTerm.trim().toLowerCase();
		if (!normalizedSearch) {
			return properties;
		}

		return properties.filter((property) => {
			const searchableText = [property.title, property.property_type, property.location]
				.join(" ")
				.toLowerCase();

			return searchableText.includes(normalizedSearch);
		});
	}, [properties, searchTerm]);

	const getDraftRange = (property) => {
		if (Object.prototype.hasOwnProperty.call(draftPriceRanges, property.id)) {
			return draftPriceRanges[property.id];
		}

		const defaultMin = Number(property.minPrice ?? property.price ?? 0);
		const defaultMax = Number(property.maxPrice ?? property.price ?? 0);
		return {
			minPrice: String(defaultMin),
			maxPrice: String(Math.max(defaultMin, defaultMax)),
		};
	};

	const handlePriceRangeInput = (propertyId, field, value) => {
		setSuccessMessage("");
		setActionError("");

		setDraftPriceRanges((prev) => ({
			...prev,
			[propertyId]: {
				...(prev[propertyId] ?? { minPrice: "", maxPrice: "" }),
				[field]: value,
			},
		}));
	};

	const handleEditPrice = async (property) => {
		setActionError("");
		setSuccessMessage("");

		const draftRange = getDraftRange(property);
		const minDraft = String(draftRange.minPrice ?? "").trim();
		const maxDraft = String(draftRange.maxPrice ?? "").trim();

		if (!minDraft || !maxDraft) {
			setActionError("Both minimum and maximum prices are required.");
			return;
		}

		const parsedMin = Number(minDraft);
		const parsedMax = Number(maxDraft);

		if (!Number.isFinite(parsedMin) || parsedMin < 0) {
			setActionError("Minimum price must be a valid non-negative number.");
			return;
		}

		if (!Number.isFinite(parsedMax) || parsedMax < 0) {
			setActionError("Maximum price must be a valid non-negative number.");
			return;
		}

		if (parsedMax < parsedMin) {
			setActionError("Maximum price must be greater than or equal to minimum price.");
			return;
		}

		setSavingPropertyId(property.id);

		try {
			await updatePropertyUnitPriceRange(property.id, parsedMin, parsedMax);
			setSuccessMessage(`Updated ${property.title}: ${formatPhp(parsedMin)} - ${formatPhp(parsedMax)}.`);

			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ["admin-property-pricing"] }),
				queryClient.invalidateQueries({ queryKey: ["properties-all"] }),
				queryClient.invalidateQueries({ queryKey: ["properties-count"] }),
				queryClient.invalidateQueries({ queryKey: ["property"] }),
			]);
		} catch (saveError) {
			console.error(saveError);
			setActionError(`Failed to update ${property.title}. Please try again.`);
		} finally {
			setSavingPropertyId("");
		}
	};

	return (
		<div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
			<div className="border-b border-slate-100 px-6 py-4 bg-gradient-to-r from-slate-50 to-white">
				<h2 className="text-lg font-bold text-slate-800">Properties Section Pricing</h2>
				<p className="text-sm text-slate-400 mt-0.5">
					Update each unit price used in Listings, Properties, and Property Detail.
				</p>
			</div>

			<div className="p-5 space-y-4">
				<div className="relative max-w-md">
					<Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
					<input
						value={searchTerm}
						onChange={(event) => setSearchTerm(event.target.value)}
						placeholder="Search by property title, type, or location"
						className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 py-2.5 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400 focus:bg-white"
					/>
				</div>

				{actionError ? (
					<div className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5">
						<AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
						<span>{actionError}</span>
					</div>
				) : null}

				{successMessage ? (
					<div className="flex items-start gap-2.5 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
						<CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
						<span>{successMessage}</span>
					</div>
				) : null}

				{isLoading ? (
					<div className="py-8 text-sm text-slate-500">Loading property prices...</div>
				) : null}

				{isError ? (
					<div className="py-8 text-sm text-red-600">
						{error?.message ?? "Unable to load properties for pricing."}
					</div>
				) : null}

				{!isLoading && !isError ? (
					<div className="overflow-x-auto border border-slate-200 rounded-xl">
						<table className="min-w-full text-sm">
							<thead>
								<tr className="bg-slate-800 text-slate-200">
									<th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Property</th>
									<th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Type</th>
									<th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Location</th>
									<th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Min Price</th>
									<th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Max Price</th>
									<th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Action</th>
								</tr>
							</thead>

							<tbody className="divide-y divide-slate-100">
								{filteredProperties.map((property, index) => {
									const draftRange = getDraftRange(property);
									const parsedMin = Number(draftRange.minPrice);
									const parsedMax = Number(draftRange.maxPrice);
									const isDraftValid =
										draftRange.minPrice.trim() !== ""
										&& draftRange.maxPrice.trim() !== ""
										&& Number.isFinite(parsedMin)
										&& Number.isFinite(parsedMax)
										&& parsedMin >= 0
										&& parsedMax >= parsedMin;
									const isSaving = savingPropertyId === property.id;

									return (
										<tr key={property.id} className={index % 2 === 0 ? "bg-white" : "bg-slate-50/60"}>
											<td className="px-4 py-3 text-slate-800 font-semibold">{property.title}</td>
											<td className="px-4 py-3 text-slate-500 capitalize">{property.property_type}</td>
											<td className="px-4 py-3 text-slate-500">{property.location || "-"}</td>
											<td className="px-4 py-3">
												<input
													value={draftRange.minPrice}
													onChange={(event) => handlePriceRangeInput(property.id, "minPrice", event.target.value)}
													placeholder="Enter min price"
													className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
												/>
											</td>
											<td className="px-4 py-3">
												<input
													value={draftRange.maxPrice}
													onChange={(event) => handlePriceRangeInput(property.id, "maxPrice", event.target.value)}
													placeholder="Enter max price"
													className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
												/>
											</td>
											<td className="px-4 py-3">
												<button
													type="button"
													onClick={() => handleEditPrice(property)}
													disabled={!isDraftValid || isSaving}
													className="inline-flex items-center gap-1.5 bg-[#15803d] hover:bg-[#166534] text-white text-xs font-semibold rounded-lg px-3 py-1.5 transition-colors disabled:opacity-50"
												>
													<Save className="w-3.5 h-3.5" />
													{isSaving ? "Updating" : "Save"}
												</button>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				) : null}

				{!isLoading && !isError && filteredProperties.length === 0 ? (
					<div className="py-8 text-sm text-slate-400">No properties matched your search.</div>
				) : null}
			</div>
		</div>
	);
}
