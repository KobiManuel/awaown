import React from "react";
import HomeProductRow from "@/app/Sections/HomeProductRow";

const BestSelling = () => (
  <HomeProductRow title="Best Selling Products" params={{ sort: "bestselling" }} />
);

export default BestSelling;
