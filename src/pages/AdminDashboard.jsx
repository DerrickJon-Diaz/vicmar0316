import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { AlertCircle, ChevronLeft, ChevronRight, Filter, Home, LogOut, MapPin, Pencil, Search, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import baseMapImg from "@/images/properties_map/baseMap2.jpg";
import { auth } from "@/lib/firebase";
import { subscribeToSlotStatuses, updateSlotDetails, updateSlotStatus } from "@/lib/slotStatusService";
import { SLOT_STATUS_OPTIONS, getSlotStatusMeta, normalizeSlotStatus } from "@/lib/slotStatus";
import { buildVicinitySlots, getAllVicinityProperties } from "@/lib/vicinitySlots";
import { createPageUrl } from "../utils";

const MAP_NATURAL_WIDTH = 1404;
const MAP_NATURAL_HEIGHT = 908;
const TABLE_PAGE_SIZE = 15;
const EMPTY_EDIT_FORM = {
  lotNum: "",
  lotArea: "",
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
      label: "No Slot Data",
      fill: "rgba(107, 114, 128, 0.2)",
      hoverFill: "rgba(107, 114, 128, 0.35)",
      stroke: "#6b7280",
    };
  }

  const statuses = [...new Set(slots.map((slot) => slot.currentStatus))];
  if (statuses.length === 1) {
    const statusMeta = getSlotStatusMeta(statuses[0]);
    return {
      label: statusMeta.label,
      fill: hexToRgba(statusMeta.color, 0.28),
      hoverFill: hexToRgba(statusMeta.color, 0.45),
      stroke: statusMeta.color,
    };
  }

  return {
    label: "Mixed",
    fill: "rgba(14, 165, 233, 0.28)",
    hoverFill: "rgba(14, 165, 233, 0.45)",
    stroke: "#0284c7",
  };
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [adminUser, setAdminUser] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [statusOverrides, setStatusOverrides] = useState({});
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [savingSlotId, setSavingSlotId] = useState("");
  const [syncError, setSyncError] = useState("");
  const [actionError, setActionError] = useState("");
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [hoveredPropertyId, setHoveredPropertyId] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [editingSlotId, setEditingSlotId] = useState("");
  const [slotEditForm, setSlotEditForm] = useState(EMPTY_EDIT_FORM);
  const [savingDetailSlotId, setSavingDetailSlotId] = useState("");
  const editorTopRef = useRef(null);

  const allProperties = useMemo(() => getAllVicinityProperties(), []);
  const allSlots = useMemo(() => buildVicinitySlots(allProperties), [allProperties]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAdminUser(user);
      setIsCheckingAuth(false);

      if (!user) {
        navigate(createPageUrl("AdminLogin"), { replace: true });
      }
    });

    return unsubscribe;
  }, [navigate]);

  useEffect(() => {
    if (!adminUser) {
      return undefined;
    }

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
  }, [adminUser]);

  const slotsWithStatus = useMemo(() => {
    return allSlots.map((slot) => {
      const override = statusOverrides[slot.slotId];
      const currentStatus = normalizeSlotStatus(override?.status ?? slot.defaultStatus);
      const currentMeta = getSlotStatusMeta(currentStatus);
      const effectiveLotArea = override?.lotArea ?? slot.lotArea;

      return {
        ...slot,
        lotNum: String(override?.lotNum ?? slot.lotNum ?? "").trim(),
        lotArea: effectiveLotArea === "" || effectiveLotArea === undefined ? null : effectiveLotArea,
        blockNum: String(override?.blockNum ?? slot.blockNum ?? "").trim(),
        phase: String(override?.phase ?? slot.phase ?? "").trim(),
        type: String(override?.type ?? slot.type ?? "").trim(),
        currentStatus,
        currentMeta,
        hasOverride: Boolean(override),
      };
    });
  }, [allSlots, statusOverrides]);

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

  const filteredSlots = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    const filtered = slotsWithStatus.filter((slot) => {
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
        slot.unitKey ? `unit ${slot.unitKey}` : "single",
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(normalizedSearch);
    });

    return filtered.sort((slotA, slotB) => {
      const lotDifference = extractLotSortValue(slotA.lotNum) - extractLotSortValue(slotB.lotNum);
      if (lotDifference !== 0) {
        return lotDifference;
      }

      return String(slotA.lotNum).localeCompare(String(slotB.lotNum));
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

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handleStatusChange = async (slot, status) => {
    setActionError("");
    setSavingSlotId(slot.slotId);

    try {
      await updateSlotStatus(slot, status, adminUser?.email ?? "admin");
    } catch (error) {
      console.error(error);
      setActionError(`Failed to update status for lot ${slot.lotNum}.`);
    } finally {
      setSavingSlotId("");
    }
  };

  const startSlotEdit = (slot, { scrollToEditor = false } = {}) => {
    setActionError("");
    setEditingSlotId(slot.slotId);
    setSlotEditForm({
      lotNum: slot.lotNum ?? "",
      lotArea: slot.lotArea === null || slot.lotArea === undefined ? "" : String(slot.lotArea),
      blockNum: slot.blockNum ?? "",
      phase: slot.phase ?? "",
      type: slot.type ?? "",
    });

    if (scrollToEditor) {
      window.requestAnimationFrame(() => {
        editorTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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

  const handleSlotDetailsSave = async (slot) => {
    const trimmedLotNum = slotEditForm.lotNum.trim();
    const trimmedLotArea = slotEditForm.lotArea.trim();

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

    setActionError("");
    setSavingDetailSlotId(slot.slotId);

    try {
      await updateSlotDetails(
        slot.slotId,
        {
          lotNum: trimmedLotNum,
          lotArea: trimmedLotArea === "" ? null : Number(trimmedLotArea),
          blockNum: slotEditForm.blockNum.trim(),
          phase: slotEditForm.phase.trim(),
          type: slotEditForm.type.trim(),
        },
        adminUser?.email ?? "admin",
      );

      setEditingSlotId("");
      setSlotEditForm(EMPTY_EDIT_FORM);
    } catch (error) {
      console.error(error);
      setActionError(`Failed to update details for lot ${slot.lotNum}.`);
    } finally {
      setSavingDetailSlotId("");
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    navigate(createPageUrl("AdminLogin"), { replace: true });
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center gap-4 px-4">
        <div className="w-10 h-10 border-4 border-green-900 border-t-emerald-400 rounded-full animate-spin" />
        <p className="text-sm text-slate-400 font-medium tracking-wide">Loading dashboard…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top navigation bar */}
      <header className="bg-gradient-to-r from-[#0f4c28] to-[#15803d] shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-8 h-8 bg-white/10 rounded-lg">
                <Shield className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-xs text-green-200 font-medium tracking-widest uppercase">Admin Panel</p>
                <p className="text-white font-bold text-sm leading-tight">Vicinity Slot Dashboard</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2 bg-white/10 border border-white/20 rounded-lg px-3 py-1.5">
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs text-green-100 font-medium">{adminUser?.email}</span>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-medium rounded-lg px-3 py-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Stats row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex items-center gap-4">
            <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
              <Home className="w-5 h-5 text-slate-500" />
            </div>
            <div>
              <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">Total Slots</p>
              <p className="text-2xl font-bold text-slate-800 mt-0.5">{statusSummary.total}</p>
            </div>
          </div>
          {SLOT_STATUS_OPTIONS.map((option) => (
            <div key={option.value} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex items-center gap-4" style={{ borderLeftWidth: "4px", borderLeftColor: option.color }}>
              <div>
                <p className="text-xs text-slate-400 font-medium uppercase tracking-wider">{option.label}</p>
                <p className="text-2xl font-bold mt-0.5" style={{ color: option.color }}>
                  {statusSummary[option.value]}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div ref={editorTopRef} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="border-b border-slate-100 px-6 py-4 bg-gradient-to-r from-slate-50 to-white">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <MapPin className="w-4 h-4 text-[#15803d]" />
                  <p className="text-xs font-bold uppercase tracking-widest text-[#15803d]">Interactive Editor</p>
                </div>
                <h2 className="text-lg font-bold text-slate-800">Select Slot Availability on Vicinity Map</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Click any slot area on the map, then choose availability for each lot in that area.
                </p>
              </div>
            </div>
          </div>

          <div className="p-5">

          {syncError ? (
            <div className="mb-4 flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{syncError}</span>
            </div>
          ) : null}

          {actionError ? (
            <div className="mb-4 flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{actionError}</span>
            </div>
          ) : null}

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
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedPropertyId(property.id);
                        }}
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
                            <p className="text-xs text-slate-400 mt-0.5">{slot.lotArea ? `${slot.lotArea} sqm` : "Area N/A"}</p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full`}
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

                        {editingSlotId === slot.slotId ? (
                          <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Edit Lot Details</p>
                            <div className="grid grid-cols-2 gap-2">
                              <label className="text-xs font-medium text-slate-500">
                                Lot Number
                                <input
                                  value={slotEditForm.lotNum}
                                  onChange={(event) => handleSlotEditField("lotNum", event.target.value)}
                                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                                  placeholder="Lot number"
                                />
                              </label>
                              <label className="text-xs font-medium text-slate-500">
                                Lot Area (sqm)
                                <input
                                  value={slotEditForm.lotArea}
                                  onChange={(event) => handleSlotEditField("lotArea", event.target.value)}
                                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                                  placeholder="e.g. 66"
                                />
                              </label>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <label className="text-xs font-medium text-slate-500">
                                Block
                                <input
                                  value={slotEditForm.blockNum}
                                  onChange={(event) => handleSlotEditField("blockNum", event.target.value)}
                                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                                  placeholder="Block"
                                />
                              </label>
                              <label className="text-xs font-medium text-slate-500">
                                Phase
                                <input
                                  value={slotEditForm.phase}
                                  onChange={(event) => handleSlotEditField("phase", event.target.value)}
                                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                                  placeholder="Phase"
                                />
                              </label>
                            </div>

                            <label className="text-xs font-medium text-slate-500 block">
                              Property Type
                              <input
                                value={slotEditForm.type}
                                onChange={(event) => handleSlotEditField("type", event.target.value)}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400"
                                placeholder="Property type"
                              />
                            </label>

                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                className="flex-1 bg-[#15803d] hover:bg-[#166534] text-white text-xs font-semibold rounded-lg px-3 py-1.5 transition-colors disabled:opacity-50"
                                onClick={() => handleSlotDetailsSave(slot)}
                                disabled={savingDetailSlotId === slot.slotId}
                              >
                                {savingDetailSlotId === slot.slotId ? "Saving…" : "Save Details"}
                              </button>
                              <button
                                type="button"
                                className="border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium rounded-lg px-3 py-1.5 transition-colors disabled:opacity-50"
                                onClick={cancelSlotEdit}
                                disabled={savingDetailSlotId === slot.slotId}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : null}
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

          {/* Search & Filter toolbar */}
          <div className="border-t border-slate-100 my-5" />

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search by lot, block, phase, or type…"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 py-2.5 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400 focus:bg-white"
              />
            </div>

            <div className="relative min-w-[190px]">
              <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-8 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-300 focus:border-green-400 focus:bg-white appearance-none"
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

          <div className="mt-4 overflow-x-auto border border-slate-200 rounded-xl shadow-sm">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-slate-700 to-slate-800 text-slate-200">
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Lot</th>
                  <th className="text-left font-semibold px-4 py-3 text-xs uppercase tracking-wider">Area</th>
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
                    className={`transition-colors cursor-pointer ${
                      selectedPropertyId === slot.propertyId
                        ? "bg-green-50 border-l-4 border-l-[#15803d]"
                        : rowIndex % 2 === 0 ? "bg-white hover:bg-slate-50" : "bg-slate-50/60 hover:bg-slate-100/60"
                    }`}
                  >
                    <td className="px-4 py-3 text-slate-800 font-semibold">{slot.lotNum}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.lotArea ? `${slot.lotArea} m²` : "—"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.unitKey ? `Unit ${slot.unitKey}` : "—"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.blockNum || "—"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.phase || "—"}</td>
                    <td className="px-4 py-3 text-slate-500">{slot.type || "—"}</td>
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
                          setSelectedPropertyId(slot.propertyId);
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

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-400">
              Showing <span className="font-semibold text-slate-600">{paginatedSlots.length}</span> of{" "}
              <span className="font-semibold text-slate-600">{filteredSlots.length}</span> filtered slots
              {filteredSlots.length < slotsWithStatus.length && (
                <> (out of {slotsWithStatus.length} total)</>
              )}
              {" "}&mdash; Page <span className="font-semibold text-slate-600">{currentPage}</span> of{" "}
              <span className="font-semibold text-slate-600">{totalPages}</span>
            </p>

            <div className="flex items-center gap-1.5">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                className="flex items-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium rounded-lg px-3 py-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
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
                className="flex items-center gap-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium rounded-lg px-3 py-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          </div>{/* end inner padding div */}
        </div>
      </div>
    </div>
  );
}