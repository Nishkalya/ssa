export interface CompanyDetailProfile {
  id: string;
  companyName: string; // Legal / Billing Format Name (e.g. SHOBHIT SALES AGENCIES)
  tradeName?: string;
  gstNumber: string;
  panNumber?: string;
  phoneNumber: string;
  email: string;
  website?: string;
  billingAddress: string;
  shippingAddress: string;
  city: string;
  state: string;
  stateCode?: string;
  pincode?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  branchName?: string;
  billingTerms?: string;
  isDefault: boolean;
  createdBy?: string;
  createdAt: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface CompanyDetailFormInput {
  companyName: string;
  tradeName?: string;
  gstNumber: string;
  panNumber?: string;
  phoneNumber: string;
  email: string;
  website?: string;
  billingAddress: string;
  shippingAddress: string;
  city: string;
  state: string;
  stateCode?: string;
  pincode?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  branchName?: string;
  billingTerms?: string;
  isDefault: boolean;
}
