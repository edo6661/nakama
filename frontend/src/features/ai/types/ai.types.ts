export interface AIFeatureFlags {
  cv_autofill: boolean
  chatbot_public: boolean
  chatbot_auth: boolean
}

export interface AIStatusResponse {
  enabled: boolean
  available: boolean
  features: AIFeatureFlags
}
