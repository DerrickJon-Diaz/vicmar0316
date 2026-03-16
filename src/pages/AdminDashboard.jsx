import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { AlertCircle, ArrowRight, Home, MapPinned, MessageCircle, PhilippinePeso, SendHorizontal } from "lucide-react";
import AdminLayout from "@/components/AdminLayout";
import { auth } from "@/lib/firebase";
import { subscribeToSlotStatuses } from "@/lib/slotStatusService";
import { buildVicinitySlots, getAllVicinityProperties } from "@/lib/vicinitySlots";
import { normalizeSlotStatus } from "@/lib/slotStatus";
import { createPageUrl } from "@/utils";
import {
  appendAdminMessage,
  endSupportSession,
  setConversationStatus,
  subscribeToSupportSessions,
} from "@/lib/supportChatService";

const ADMIN_AGENT_NAME_KEY = "vicmar_admin_agent_name";

function formatPhp(value) {
  if (!Number.isFinite(value)) {
    return "-";
  }

  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function AdminDashboard() {
  const [statusOverrides, setStatusOverrides] = useState({});
  const [syncError, setSyncError] = useState("");
  const [isAdminSessionReady, setIsAdminSessionReady] = useState(false);
  const [supportSessions, setSupportSessions] = useState([]);
  const [activeSupportSessionId, setActiveSupportSessionId] = useState("");
  const [adminReply, setAdminReply] = useState("");
  const [adminAgentName, setAdminAgentName] = useState(() => {
    const storedName = localStorage.getItem(ADMIN_AGENT_NAME_KEY);
    return storedName ? storedName.trim() : "Admin";
  });
  const supportMessagesRef = useRef(null);

  const allProperties = useMemo(() => getAllVicinityProperties(), []);
  const allSlots = useMemo(() => buildVicinitySlots(allProperties), [allProperties]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setIsAdminSessionReady(Boolean(user && !user.isAnonymous));
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!isAdminSessionReady) {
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
  }, [isAdminSessionReady]);

  useEffect(() => {
    if (!isAdminSessionReady) {
      return undefined;
    }

    const unsubscribe = subscribeToSupportSessions(
      (nextSessions) => {
        const queue = nextSessions.filter((session) => session.liveAgentRequested);
        setSupportSessions(queue);

        setActiveSupportSessionId((currentId) => {
          if (currentId && queue.some((session) => session.id === currentId)) {
            return currentId;
          }

          return queue[0]?.id ?? "";
        });
      },
      (error) => {
        console.error(error);
        setSyncError("Unable to sync live agent chat right now.");
      },
      { allowAnonymous: false },
    );

    return unsubscribe;
  }, [isAdminSessionReady]);

  const slotsWithStatus = useMemo(() => {
    return allSlots.map((slot) => {
      const override = statusOverrides[slot.slotId];
      const currentStatus = normalizeSlotStatus(override?.status ?? slot.defaultStatus);
      const effectivePrice = override?.price ?? slot.price;

      return {
        ...slot,
        currentStatus,
        price: effectivePrice === "" || effectivePrice === undefined ? null : Number(effectivePrice),
      };
    });
  }, [allSlots, statusOverrides]);

  const summary = useMemo(() => {
    const result = {
      totalSlots: slotsWithStatus.length,
      available: 0,
      reserved: 0,
      notAvailable: 0,
      pricedSlots: 0,
      avgPrice: 0,
      minPrice: null,
      maxPrice: null,
    };

    let totalPrice = 0;

    slotsWithStatus.forEach((slot) => {
      if (slot.currentStatus === "available") {
        result.available += 1;
      } else if (slot.currentStatus === "reserved") {
        result.reserved += 1;
      } else {
        result.notAvailable += 1;
      }

      if (Number.isFinite(slot.price)) {
        result.pricedSlots += 1;
        totalPrice += slot.price;

        if (result.minPrice === null || slot.price < result.minPrice) {
          result.minPrice = slot.price;
        }

        if (result.maxPrice === null || slot.price > result.maxPrice) {
          result.maxPrice = slot.price;
        }
      }
    });

    if (result.pricedSlots > 0) {
      result.avgPrice = Math.round(totalPrice / result.pricedSlots);
    }

    return result;
  }, [slotsWithStatus]);

  const supportSummary = useMemo(() => {
    const result = {
      totalRequests: supportSessions.length,
      waiting: 0,
      active: 0,
      closed: 0,
    };

    supportSessions.forEach((session) => {
      if (session.status === "awaiting-agent") {
        result.waiting += 1;
      } else if (session.status === "agent-connected") {
        result.active += 1;
      } else if (session.status === "closed") {
        result.closed += 1;
      }
    });

    return result;
  }, [supportSessions]);

  const activeSupportSession = useMemo(
    () => supportSessions.find((session) => session.id === activeSupportSessionId) ?? null,
    [supportSessions, activeSupportSessionId],
  );

  useEffect(() => {
    if (!supportMessagesRef.current) {
      return;
    }

    supportMessagesRef.current.scrollTop = supportMessagesRef.current.scrollHeight;
  }, [activeSupportSessionId, activeSupportSession?.messages?.length]);

  useEffect(() => {
    const normalizedName = adminAgentName.trim() || "Admin";
    localStorage.setItem(ADMIN_AGENT_NAME_KEY, normalizedName);
  }, [adminAgentName]);

  const adminDisplayName = useMemo(() => adminAgentName.trim() || "Admin", [adminAgentName]);

  const quickReplyTemplates = useMemo(() => {
    return [
      {
        label: "Intro",
        text: `Hello, I am ${adminDisplayName} from Vicmar Homes. How can I help you today?`,
      },
      {
        label: "Ask Details",
        text: "Thank you for contacting us. May I get your preferred property type and budget so I can assist you better?",
      },
      {
        label: "Schedule Visit",
        text: "We can schedule your site visit. Please share your preferred date and time.",
      },
      {
        label: "Closing",
        text: "Thank you for your time. If you need more help, just send us a message anytime.",
      },
    ];
  }, [adminDisplayName]);

  const handleUseQuickReply = (text) => {
    setAdminReply(text);
  };

  const handleSendAdminReply = (event) => {
    event.preventDefault();
    const nextReply = adminReply.trim();
    if (!nextReply || !activeSupportSessionId) {
      return;
    }

    appendAdminMessage(activeSupportSessionId, nextReply, adminDisplayName);
    setAdminReply("");
  };

  const handleConnectToLiveChat = () => {
    if (!activeSupportSessionId) {
      return;
    }

    setConversationStatus(activeSupportSessionId, "agent-connected");
  };

  const handleCloseConversation = async () => {
    if (!activeSupportSessionId) {
      return;
    }

    await endSupportSession(activeSupportSessionId);
  };

  const getSessionStatusClassName = (status) => {
    if (status === "awaiting-agent") {
      return "bg-amber-100 text-amber-700";
    }

    if (status === "agent-connected") {
      return "bg-emerald-100 text-emerald-700";
    }

    if (status === "closed") {
      return "bg-slate-200 text-slate-700";
    }

    return "bg-slate-100 text-slate-600";
  };

  const getSessionStatusLabel = (status) => {
    if (status === "awaiting-agent") {
      return "Waiting";
    }

    if (status === "agent-connected") {
      return "Live";
    }

    if (status === "closed") {
      return "Closed";
    }

    return "Bot";
  };

  return (
    <AdminLayout
      currentPageName="AdminDashboard"
      title="Admin Overview"
      subtitle="Quick summary and shortcuts to slot and property pricing pages"
    >
      <div className="space-y-6">
        {syncError ? (
          <div className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{syncError}</span>
          </div>
        ) : null}

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-7 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Total Slots</p>
            <p className="text-3xl font-bold text-slate-800 mt-1">{summary.totalSlots}</p>
          </div>
          <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm p-5">
            <p className="text-xs text-emerald-600 uppercase tracking-wider font-semibold">Available</p>
            <p className="text-3xl font-bold text-emerald-600 mt-1">{summary.available}</p>
          </div>
          <div className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5">
            <p className="text-xs text-amber-600 uppercase tracking-wider font-semibold">Reserved</p>
            <p className="text-3xl font-bold text-amber-600 mt-1">{summary.reserved}</p>
          </div>
          <div className="bg-white rounded-2xl border border-rose-100 shadow-sm p-5">
            <p className="text-xs text-rose-600 uppercase tracking-wider font-semibold">Not Available</p>
            <p className="text-3xl font-bold text-rose-600 mt-1">{summary.notAvailable}</p>
          </div>
          <div className="bg-white rounded-2xl border border-sky-100 shadow-sm p-5">
            <p className="text-xs text-sky-600 uppercase tracking-wider font-semibold">Average Slot Price</p>
            <p className="text-xl font-bold text-sky-700 mt-2">{formatPhp(summary.avgPrice)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm p-5">
            <p className="text-xs text-emerald-600 uppercase tracking-wider font-semibold">Min Slot Price</p>
            <p className="text-xl font-bold text-emerald-700 mt-2">{summary.minPrice === null ? "-" : formatPhp(summary.minPrice)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm p-5">
            <p className="text-xs text-indigo-600 uppercase tracking-wider font-semibold">Max Slot Price</p>
            <p className="text-xl font-bold text-indigo-700 mt-2">{summary.maxPrice === null ? "-" : formatPhp(summary.maxPrice)}</p>
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Link
            to={createPageUrl("AdminSlots")}
            className="group bg-white rounded-2xl border border-slate-200 shadow-sm p-5 hover:border-[#15803d]/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#15803d]/10 text-[#15803d]">
                  <MapPinned className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-800 mt-3">Slot Management</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Update slot availability, edit lot details, and adjust per-slot pricing.
                </p>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-[#15803d] transition-colors" />
            </div>
          </Link>

          <Link
            to={createPageUrl("AdminPropertyPricing")}
            className="group bg-white rounded-2xl border border-slate-200 shadow-sm p-5 hover:border-[#15803d]/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#15803d]/10 text-[#15803d]">
                  <PhilippinePeso className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-800 mt-3">Properties Pricing</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Change unit prices used by the public Properties, Listings, and details pages.
                </p>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-[#15803d] transition-colors" />
            </div>
          </Link>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-start gap-3">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-slate-100 text-slate-500">
              <Home className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Admin Workflow</h3>
              <p className="text-sm text-slate-500 mt-1">
                Use Slot Management for map-based availability and per-lot pricing, then use Properties Pricing for unit model prices.
              </p>
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-800">Live Agent Requests</h3>
              <p className="text-sm text-slate-500 mt-1">
                Reply to users who requested live chat from the FAQ chatbot.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                Total {supportSummary.totalRequests}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 font-semibold">
                Waiting {supportSummary.waiting}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                Live {supportSummary.active}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[320px,1fr] gap-4">
            <div className="border border-slate-200 rounded-xl p-2.5 bg-slate-50 max-h-[430px] overflow-y-auto space-y-2">
              {supportSessions.length === 0 ? (
                <p className="text-sm text-slate-500 p-2">No live-agent request yet.</p>
              ) : (
                supportSessions.map((session) => {
                  const isSelected = session.id === activeSupportSessionId;
                  const lastMessage = session.messages?.[session.messages.length - 1];

                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => setActiveSupportSessionId(session.id)}
                      className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors ${
                        isSelected
                          ? "bg-white border-[#15803d]/50 shadow-sm"
                          : "bg-white border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-700 truncate">{session.visitorLabel}</p>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${getSessionStatusClassName(session.status)}`}>
                          {getSessionStatusLabel(session.status)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">{lastMessage?.text ?? "No messages yet."}</p>
                    </button>
                  );
                })
              )}
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              {activeSupportSession ? (
                <>
                  <div className="border-b border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-[#15803d]/10 text-[#15803d] inline-flex items-center justify-center">
                        <MessageCircle className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-700">{activeSupportSession.visitorLabel}</p>
                        <p className="text-xs text-slate-400">Session {activeSupportSession.id.slice(-8).toUpperCase()}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConnectToLiveChat}
                        disabled={activeSupportSession.status === "agent-connected"}
                        className="text-xs font-semibold rounded-lg px-3 py-1.5 bg-[#15803d] text-white hover:bg-[#166534] disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {activeSupportSession.status === "agent-connected" ? "Live Connected" : "Connect Live"}
                      </button>
                      <button
                        type="button"
                        onClick={handleCloseConversation}
                        disabled={activeSupportSession.status === "closed"}
                        className="text-xs font-semibold rounded-lg px-3 py-1.5 border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  <div ref={supportMessagesRef} className="max-h-[290px] min-h-[230px] overflow-y-auto bg-slate-50 px-4 py-3 space-y-2.5">
                    {(activeSupportSession.messages ?? []).map((message) => {
                      const isAdmin = message.sender === "admin";
                      const isUser = message.sender === "user";
                      const bubbleClassName = isAdmin
                        ? "bg-[#15803d] text-white"
                        : isUser
                          ? "bg-white text-slate-700 border border-slate-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200";

                      return (
                        <div key={message.id} className={`flex ${isAdmin ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${bubbleClassName}`}>
                            {isAdmin ? <p className="text-[10px] font-semibold text-emerald-100 mb-1">{message.adminName ?? "Admin"}</p> : null}
                            <p>{message.text}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border-t border-slate-200 p-3 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <label htmlFor="admin-agent-name" className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                        Agent name
                      </label>
                      <input
                        id="admin-agent-name"
                        type="text"
                        value={adminAgentName}
                        onChange={(event) => setAdminAgentName(event.target.value)}
                        placeholder="Enter your name"
                        className="w-full sm:w-[220px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803d]/20"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {quickReplyTemplates.map((template) => (
                        <button
                          key={template.label}
                          type="button"
                          onClick={() => handleUseQuickReply(template.text)}
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        >
                          {template.label}
                        </button>
                      ))}
                    </div>

                    <form onSubmit={handleSendAdminReply} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={adminReply}
                        onChange={(event) => setAdminReply(event.target.value)}
                        placeholder="Type your reply to the user"
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803d]/20"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#15803d] text-white hover:bg-[#166534]"
                      >
                        <SendHorizontal className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                </>
              ) : (
                <div className="h-full min-h-[320px] flex items-center justify-center px-4">
                  <p className="text-sm text-slate-500 text-center">Select a live-agent request to view and reply.</p>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}
