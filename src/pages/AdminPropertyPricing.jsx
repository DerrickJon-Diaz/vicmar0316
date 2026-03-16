import React from "react";
import AdminLayout from "@/components/AdminLayout";
import PricingManagement from "@/components/PricingManagement";

export default function AdminPropertyPricing() {
  return (
    <AdminLayout
      currentPageName="AdminPropertyPricing"
      title="Properties Pricing"
      subtitle="Update prices shown in Properties, Listings, and Property Detail pages"
    >
      <PricingManagement />
    </AdminLayout>
  );
}
