package domain

// ChatMessage represents a single user or assistant turn sent to the chatbot gateway.
type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// ChatRequest is the public and authenticated chatbot request payload accepted by Go.
type ChatRequest struct {
	Messages []ChatMessage `json:"messages"`
	Lang     string        `json:"lang,omitempty"`
}

// ChatProxyRequest is forwarded from Go to the internal ai-service sidecar.
type ChatProxyRequest struct {
	Messages []ChatMessage `json:"messages"`
	Mode     string        `json:"mode"`
	Lang     string        `json:"lang,omitempty"`
}
