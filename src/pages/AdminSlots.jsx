import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Filter, MapPin, Pencil, Save, Search, X } from "lucide-react";
import AdminLayout from "@/components/AdminLayout";
import baseMapImg from "@/images/properties_map/baseMap2.jpg";
import { auth } from "@/lib/firebase";
import { subscribeToSlotStatuses, updateSlotDetails, updateSlotStatus } from "@/lib/slotStatusService";
import { SLOT_STATUS_OPTIONS, getSlotStatusMeta, normalizeSlotStatus } from "@/lib/slotStatus";
import { buildVicinitySlots, getAllVicinityProperties } from "@/lib/vicinitySlots";

const MAP_NATURAL_WIDTH = 1404;
const MAP_NATURAL_HEIGHT = 908;
const TABLE_PAGE_SIZE = 15;
const EMPTY_EDIT_FORM = {
  lotNum: "",
  lotArea: "",
  price: "",
  unitKey: "",
  blockNum: "",
  phase: "",
  type: "",
};

function extractLotSortValue(lotNum) {
  const match = String(lotNum ?? "").match(/\d+/);
  return match ? Number(match[0]) : Number.POSITIVE_INFINITY;
}

function parseCoords(coordsStr) {
  if (!coordsStr) {
    return [];
  }

  const nums = String(coordsStr)
    .split(",")
    .map((value) => Number(value.trim()))
    .filter((value) => !Number.isNaN(value));

  const points = [];
  for (let index = 0; index < nums.length; index += 2) {
    if (nums[index + 1] === undefined) {
      break;
    }

    points.push({ x: nums[index], y: nums[index + 1] });
  }

  return points;
}

function pointsToSvg(points) {
  return points.map((point) => `${point.x},${point.y}`).join(" ");
}

function hexToRgba(hexColor, opacity) {
  const clean = String(hexColor ?? "").replace("#", "").trim();
  if (clean.length !== 6) {
    return `rgba(107, 114, 128, ${opacity})`;
  }

  const red = Number.parseInt(clean.slice(0, 2), 16);
  const green = Number.parseInt(clean.slice(2, 4), 16);
  const blue = Number.parseInt(clean.slice(4, 6), 16);

  return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
}

function getAreaVisual(slots) {
  if (!slots.length) {
    return {
      fill: "rgba(107, 114, 128, 0.2)",
      hoverFill: "rgba(107, 114, 128, 0.35)",
      stroke: "#6b7280",
    };
  }

  const statuses = [...new Set(slots.map((slot) => slot.currentStatus))];
  if (statuses.length === 1) {
    const statusMeta = getSlotStatusMeta(statuses[0]);
    return {
      fill: hexToRgba(statusMeta.color, 0.28),
      hoverFill: hexToRgba(statusMeta.color, 0.45),
      stroke: statusMeta.color,
    };
  }

  return {
    fill: "rgba(14, 165, 233, 0.28)",
    hoverFill: "rgba(14, 165, 233, 0.45)",
    stroke: "#0284c7",
  };
}

function formatPhp(value) {
  if (value === null || value === undefined || value === "") {
    return "-";
  }

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return "-";
  }

  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  }).format(numericValue);
}

export default function AdminSlots() {
  const [statusOverrides, setStatusOverrides] = useState({});
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [savingSlotId, setSavingSlotId] = useState("");
  const [syncError, setSyncError] = useState("");
  const [actionError, setActionError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [editingSlotId, setEditingSlotId] = useState("");
  const [slotEditForm, setSlotEditForm] = useState(EMPTY_EDIT_FORM);
  const [savingDetailSlotId, setSavingDetailSlotId] = useState("");
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [hoveredPropertyId, setHoveredPropertyId] = useState("");
  const editPanelRef = useRef(null);

  const allProperties = useMemo(() => getAllVicinityProperties(), []);
  const allSlots = useMemo(() => buildVicinitySlots(allProperties), [allProperties]);

  useEffect(() => {
    const unsubscribe = subscribeToSlotStatuses(
      (nextStatuses) => {
        setStatusOverrides(nextStatuses);
        setSyncError("");
      },
      (error) => {
        console.error(error);
        setSyncError("Unable to sync live slot status right now.");
      },
    );

    return unsubscribe;
  }, []);

  const slotsWithStatus = useMemo(() => {
    const nextSlots = allSlots.map((slot) => {
      const override = statusOverrides[slot.slotId];
      const currentStatus = normalizeSlotStatus(override?.status ?? slot.defaultStatus);
      const currentMeta = getSlotStatusMeta(currentStatus);
      const effectiveLotArea = override?.lotArea ?? slot.lotArea;
      const effectivePrice = override?.price ?? slot.price;

      return {
        ...slot,
        lotNum: String(override?.lotNum ?? slot.lotNum ?? "").trim(),
        lotArea: effectiveLotArea === "" || effectiveLotArea === undefined ? null : effectiveLotArea,
        price: effectivePrice === "" || effectivePrice === undefined ? null : effectivePrice,
        unitKey: String(override?.unitKey ?? slot.unitKey ?? "").trim(),
        blockNum: String(override?.blockNum ?? slot.blockNum ?? "").trim(),
        phase: String(override?.phase ?? slot.phase ?? "").trim(),
        type: String(override?.type ?? slot.type ?? "").trim(),
        currentStatus,
        currentMeta,
        hasOverride: Boolean(override),
      };
    });

    return nextSlots.sort((slotA, slotB) => {
      const lotDifference = extractLotSortValue(slotA.lotNum) - extractLotSortValue(slotB.lotNum);
      if (lotDifference !== 0) {
        return lotDifference;
      }

      return String(slotA.lotNum).localeCompare(String(slotB.lotNum));
    });
  }, [allSlots, statusOverrides]);

  const statusSummary = useMemo(() => {
    const summary = {
      total: slotsWithStatus.length,
      available: 0,
      reserved: 0,
      not_available: 0,
    };

    slotsWithStatus.forEach((slot) => {
      summary[slot.currentStatus] += 1;
    });

    return summary;
  }, [slotsWithStatus]);

  const slotsByPropertyId = useMemo(() => {
    const map = {};

    slotsWithStatus.forEach((slot) => {
      if (!map[slot.propertyId]) {
        map[slot.propertyId] = [];
      }

      map[slot.propertyId].push(slot);
    });

    return map;
  }, [slotsWithStatus]);

  const selectedProperty = useMemo(() => {
    return allProperties.find((property) => property.id === selectedPropertyId) ?? null;
  }, [allProperties, selectedPropertyId]);

  const selectedPropertySlots = useMemo(() => {
    if (!selectedProperty) {
      return [];
    }

    const propertySlots = slotsByPropertyId[selectedProperty.id] ?? [];

    return [...propertySlots].sort((slotA, slotB) => {
      const lotDifference = extractLotSortValue(slotA.lotNum) - extractLotSortValue(slotB.lotNum);
      if (lotDifference !== 0) {
        return lotDifference;
      }

      return String(slotA.lotNum).localeCompare(String(slotB.lotNum));
    });
  }, [selectedProperty, slotsByPropertyId]);

  useEffect(() => {
    if (!selectedPropertyId && allProperties.length > 0) {
      setSelectedPropertyId(allProperties[0].id);
    }
  }, [allProperties, selectedPropertyId]);

  const filteredSlots = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return slotsWithStatus.filter((slot) => {
      if (statusFilter !== "all" && slot.currentStatus !== statusFilter) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      const searchableText = [
        slot.lotNum,
        slot.blockNum,
        slot.phase,
        slot.type,
        slot.price,
        slot.unitKey ? `unit ${slot.unitKey}` : "single",
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(normalizedSearch);
    });
  }, [slotsWithStatus, searchTerm, statusFilter]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(filteredSlots.length / TABLE_PAGE_SIZE));
  }, [filteredSlots.length]);

  const paginatedSlots = useMemo(() => {
    const startIndex = (currentPage - 1) * TABLE_PAGE_SIZE;
    const endIndex = startIndex + TABLE_PAGE_SIZE;
    return filteredSlots.slice(startIndex, endIndex);
  }, [currentPage, filteredSlots]);

  const currentlyEditingSlot = useMemo(() => {
    return slotsWithStatus.find((slot) => slot.slotId === editingSlotId) ?? null;
  }, [editingSlotId, slotsWithStatus]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (!editingSlotId) {
      return;
    }

    const editedSlotStillVisible = slotsWithStatus.some((slot) => slot.slotId === editingSlotId);
    if (!editedSlotStillVisible) {
      setEditingSlotId("");
      setSlotEditForm(EMPTY_EDIT_FORM);
    }
  }, [editingSlotId, slotsWithStatus]);

  const handleStatusChange = async (slot, status) => {
    setActionError("");
    setSavingSlotId(slot.slotId);

    try {
      await updateSlotStatus(slot, status, auth.currentUser?.email ?? "admin");
    } catch (error) {
      console.error(error);
      setActionError(`Failed to update status for lot ${slot.lotNum}.`);
    } finally {
      setSavingSlotId("");
    }
  };

  const startSlotEdit = (slot, { scrollToEditor = true } = {}) => {
    setActionError("");
    setSelectedPropertyId(slot.propertyId);
    setEditingSlotId(slot.slotId);
    setSlotEditForm({
      lotNum: slot.lotNum ?? "",
      lotArea: slot.lotArea === null || slot.lotArea === undefined ? "" : String(slot.lotArea),
      price: slot.price === null || slot.price === undefined ? "" : String(slot.price),
      unitKey: slot.unitKey ?? "",
      blockNum: slot.blockNum ?? "",
      phase: slot.phase ?? "",
      type: slot.type ?? "",
    });

    if (scrollToEditor) {
      window.requestAnimationFrame(() => {
        editPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  const cancelSlotEdit = () => {
    setEditingSlotId("");
    setSlotEditForm(EMPTY_EDIT_FORM);
  };

  const handleSlotEditField = (fieldName, value) => {
    setSlotEditForm((prev) => ({
      ...prev,
      [fieldName]: value,
    }));
  };

  const handleSlotDetailsSave = async () => {
    if (!currentlyEditingSlot) {
      return;
    }

    const trimmedLotNum = slotEditForm.lotNum.trim();
    const trimmedLotArea = slotEditForm.lotArea.trim();
    const trimmedPrice = slotEditForm.price.trim();

    if (!trimmedLotNum) {
      setActionError("Lot number is required before saving slot details.");
      return;
    }

    if (trimmedLotArea) {
      const parsedLotArea = Number(trimmedLotArea);
      if (!Number.isFinite(parsedLotArea) || parsedLotArea < 0) {
        setActionError("Lot area must be a valid non-negative number.");
        return;
      }
    }

    if (trimmedPrice) {
      const parsedPrice = Number(trimmedPrice);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        setActionError("Slot price must be a valid non-negative number.");
        return;
      }
    }

    setActionError("");
    setSavingDetailSlotId(currentlyEditingSlot.slotId);

    try {
      await updateSlotDetails(
        currentlyEditingSlot.slotId,
        {
          lotNum: trimmedLotNum,
          lotArea: trimmedLotArea === "" ? null : Number(trimmedLotArea),
          price: trimmedPrice === "" ? null : Number(trimmedPrice),
          unitKey: slotEditForm.unitKey.trim(),
          blockNum: slotEditForm.blockNum.trim(),
          phase: slotEditForm.phase.trim(),
          type: slotEditForm.type.trim(),
        },
        auth.currentUser?.email ?? "admin",
      );

      setEditingSlotId("");
      setSlotEditForm(EMPTY_EDIT_FORM);
    } catch (error) {
      console.error(error);
      setActionError(`Failed to update details for lot ${currentlyEditingSlot.lotNum}.`);
    } finally {
      setSavingDetailSlotId("");
    }
  };

  return (
    <AdminLayout
      currentPageName="AdminSlots"
      title="Slot Management"
      subtitle="Update lot status, lot details, and slot pricing"
    >
      <div className="space-y-6">
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">Total Slots</p>
            <p className="text-2xl font-bold text-slate-800 mt-0.5">{statusSummary.total}</p>
          </div>
          {SLOT_STATUS_OPTIONS.map((option) => (
            <div
              key={option.value}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5"
              style={{ borderLeftWidth: "4px", borderLeftColor: option.color }}
            >
              <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">{option.label}</p>
              <p className="text-2xl font-bold mt-0.5" style={{ color: option.color }}>
                {statusSummary[option.value]}
              </p>
            </div>
          ))}
        </section>

        {syncError ? (
          <div className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{syncError}</span>
          </div>
        ) : null}

        {actionError ? (
          <div className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{actionError}</span>
          </div>
        ) : null}

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="border-b border-slate-100 px-6 py-4 bg-gradient-to-r from-slate-50 to-white">
            <div className="flex items-center gap-2 mb-1">
              <MapPin className="w-4 h-4 text-[#15803d]" />
              <p className="text-xs font-bold uppercase tracking-widest text-[#15803d]">Vicinity Map</p>
            </div>
            <h2 className="text-lg font-bold text-slate-800">Select Slot Availability on Map</h2>
            <p className="text-sm text-slate-400 mt-0.5">
              Click any lot area to quickly update status and jump to editing details.
            </p>
          </div>

          <div className="p-5">
            <div className="grid lg:grid-cols-[1.6fr_1fr] gap-4">
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 shadow-sm">
                <div className="relative">
                  <img src={baseMapImg} alt="Vicinity admin map" className="w-full h-auto block" draggable={false} />
                  <svg
                    className="absolute inset-0 w-full h-full"
                    viewBox={`0 0 ${MAP_NATURAL_WIDTH} ${MAP_NATURAL_HEIGHT}`}
                    preserveAspectRatio="xMidYMid meet"
                  >
                    {allProperties.map((property) => {
                      const points = parseCoords(property.coords);
                      if (!points.length) {
                        return null;
                      }

                      const propertySlots = slotsByPropertyId[property.id] ?? [];
                      const areaVisual = getAreaVisual(propertySlots);
                      const isSelected = selectedPropertyId === property.id;
                      const isHovered = hoveredPropertyId === property.id;

                      return (
                        <polygon
                          key={property.id}
                          points={pointsToSvg(points)}
                          fill={isSelected || isHovered ? areaVisual.hoverFill : areaVisual.fill}
                          stroke={isSelected ? "#111827" : areaVisual.stroke}
                          strokeWidth={isSelected ? 2.5 : 1.2}
                          style={{
                            cursor: "pointer",
                            transition: "fill 0.15s ease, stroke-width 0.15s ease",
                          }}
                          onClick={() => setSelectedPropertyId(property.id)}
                          onMouseEnter={() => setHoveredPropertyId(property.id)}
                          onMouseLeave={() => setHoveredPropertyId("")}
                        />
                      );
                    })}
                  </svg>
                </div>

                <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex flex-wrap gap-x-5 gap-y-1.5">
                  {SLOT_STATUS_OPTIONS.map((option) => (
                    <div key={option.value} className="flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-full ${option.dotClass}`} />
                      <span className="text-xs text-slate-500 font-medium">{option.label}</span>
                    </div>
                  ))}
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
                    <span className="text-xs text-slate-500 font-medium">Mixed Area</span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shadow-sm">
                {selectedProperty ? (
                  <>
                    <div className="flex items-start gap-3 bg-gradient-to-r from-[#0f4c28]/5 to-[#15803d]/5 border-b border-slate-200 px-4 py-3">
                      <div className="flex-shrink-0 w-8 h-8 bg-[#15803d]/10 rounded-lg flex items-center justify-center mt-0.5">
                        <MapPin className="w-4 h-4 text-[#15803d]" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-[#15803d]">Selected Area</p>
                        <h3 className="text-sm font-bold text-slate-800 mt-0.5">{selectedProperty.info?.type ?? "Property"}</h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Block {selectedProperty.info?.blockNum} · {selectedProperty.info?.phase}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 p-3 overflow-y-auto max-h-[460px]">
                      {selectedPropertySlots.map((slot) => (
                        <div key={slot.slotId} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-slate-300 transition-colors">
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <div>
                              <p className="text-sm font-bold text-slate-800">
                                {slot.unitKey ? `Unit ${slot.unitKey} · ` : ""}
                                Lot {slot.lotNum}
                              </p>
                              <p className="text-xs text-slate-400 mt-0.5">
                                {slot.lotArea ? `${slot.lotArea} sqm` : "Area N/A"} | {formatPhp(slot.price)}
                              </p>
                            </div>
                            <span
                              className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full"
                              style={{ backgroundColor: `${slot.currentMeta.color}18`, color: slot.currentMeta.color }}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${slot.currentMeta.dotClass}`} />
                              {slot.currentMeta.label}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              value={slot.currentStatus}
                              onChange={(event) => handleStatusChange(slot, event.target.value)}
                              disabled={savingSlotId === slot.slotId}
                              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                            >
                              {SLOT_STATUS_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              className="flex items-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-medium text-xs rounded-lg px-2.5 py-1.5 transition-colors disabled:opacity-50"
                              onClick={() => startSlotEdit(slot)}
                              disabled={savingDetailSlotId === slot.slotId}
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {!selectedPropertySlots.length ? (
                      <p className="p-4 text-sm text-slate-400">No slots were found for this selected area.</p>
                    ) : null}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
                    <MapPin className="w-8 h-8 text-slate-300" />
                    <p className="text-sm text-slate-400">Select a slot area on the map to edit availability.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search by lot, block, phase, type, or price"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 py-2.5 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
              />
            </div>

            <div className="relative min-w-[190px]">
              <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-8 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400 appearance-none"
              >
                <option value="all">All Statuses</option>
                {SLOT_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-sm">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-slate-700 to-slate-800 text-slate-200">
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Lot</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Area</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Price</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Unit</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Block</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Phase</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Type</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Status</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Source</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Edit</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {paginatedSlots.map((slot, rowIndex) => (
                  <tr
                    key={slot.slotId}
                    onClick={() => setSelectedPropertyId(slot.propertyId)}
                    className={rowIndex % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                  >
                    <td className="px-4 py-3 text-slate-800 font-semibold">{slot.lotNum}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.lotArea ? `${slot.lotArea} m2` : "-"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.price !== null ? formatPhp(slot.price) : "-"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.unitKey ? `Unit ${slot.unitKey}` : "-"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.blockNum || "-"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.phase || "-"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.type || "-"}</td>
                    <td className="px-4 py-3">
                      <select
                        value={slot.currentStatus}
                        onChange={(event) => handleStatusChange(slot, event.target.value)}
                        disabled={savingSlotId === slot.slotId}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400 disabled:opacity-60"
                      >
                        {SLOT_STATUS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      {slot.hasOverride ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-600">
                          Admin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                          Default
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className="flex items-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-medium text-xs rounded-lg px-2.5 py-1.5 transition-colors disabled:opacity-50"
                        onClick={(event) => {
                          event.stopPropagation();
                          startSlotEdit(slot, { scrollToEditor: true });
                        }}
                        disabled={savingDetailSlotId === slot.slotId}
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-400">
              Showing <span className="font-semibold text-slate-600">{paginatedSlots.length}</span> of{" "}
              <span className="font-semibold text-slate-600">{filteredSlots.length}</span> filtered slots {"-"} Page{" "}
              <span className="font-semibold text-slate-600">{currentPage}</span> of{" "}
              <span className="font-semibold text-slate-600">{totalPages}</span>
            </p>

            <div className="flex items-center gap-1.5">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                className="flex items-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium rounded-lg px-3 py-1.5 transition-colors disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#15803d] text-white text-xs font-bold">
                {currentPage}
              </span>
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                className="flex items-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium rounded-lg px-3 py-1.5 transition-colors disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {currentlyEditingSlot ? (
          <section ref={editPanelRef} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Edit Slot</p>
                <p className="text-base font-bold text-slate-800 mt-0.5">
                  {currentlyEditingSlot.unitKey ? `Unit ${currentlyEditingSlot.unitKey} - ` : ""}
                  Lot {currentlyEditingSlot.lotNum}
                </p>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                onClick={cancelSlotEdit}
                disabled={savingDetailSlotId === currentlyEditingSlot.slotId}
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <label className="text-xs font-medium text-slate-500">
                Lot Number
                <input
                  value={slotEditForm.lotNum}
                  onChange={(event) => handleSlotEditField("lotNum", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                />
              </label>
              <label className="text-xs font-medium text-slate-500">
                Lot Area (sqm)
                <input
                  value={slotEditForm.lotArea}
                  onChange={(event) => handleSlotEditField("lotArea", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                />
              </label>
              <label className="text-xs font-medium text-slate-500">
                Slot Price (PHP)
                <input
                  value={slotEditForm.price}
                  onChange={(event) => handleSlotEditField("price", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                />
              </label>
            </div>

            <div className="grid sm:grid-cols-4 gap-3 mt-3">
              <label className="text-xs font-medium text-slate-500">
                Unit
                <input
                  value={slotEditForm.unitKey}
                  onChange={(event) => handleSlotEditField("unitKey", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                />
              </label>
              <label className="text-xs font-medium text-slate-500">
                Block
                <input
                  value={slotEditForm.blockNum}
                  onChange={(event) => handleSlotEditField("blockNum", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                />
              </label>
              <label className="text-xs font-medium text-slate-500">
                Phase
                <input
                  value={slotEditForm.phase}
                  onChange={(event) => handleSlotEditField("phase", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                />
              </label>
              <label className="text-xs font-medium text-slate-500">
                Property Type
                <input
                  value={slotEditForm.type}
                  onChange={(event) => handleSlotEditField("type", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 mt-4">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 bg-[#15803d] hover:bg-[#166534] text-white text-xs font-semibold rounded-lg px-3 py-1.5 transition-colors disabled:opacity-50"
                onClick={handleSlotDetailsSave}
                disabled={savingDetailSlotId === currentlyEditingSlot.slotId}
              >
                <Save className="w-3.5 h-3.5" />
                {savingDetailSlotId === currentlyEditingSlot.slotId ? "Saving..." : "Save Details"}
              </button>
              <button
                type="button"
                className="border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium rounded-lg px-3 py-1.5 transition-colors"
                onClick={cancelSlotEdit}
                disabled={savingDetailSlotId === currentlyEditingSlot.slotId}
              >
                Cancel
              </button>
            </div>
          </section>
        ) : null}
      </div>
    </AdminLayout>
  );
}
