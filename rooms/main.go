// WebGocket rooms: the meeting point for Tux Shooter: Maps.
//
// A player opens a room and gets a code; friends join with it. The server hands
// their connection offers back and forth so the browsers can talk directly over
// UDP, and carries the game itself only for players who cannot connect directly.
// Nothing is stored: a room lives in memory and is gone when the players are.
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"sync"
	"time"
)

const (
	maxPlayers = 9
	maxRooms   = 400
	grace      = 25 * time.Second // time to come back after a dropped line
	letters    = "ABCDEFGHJKLMNPQRSTUVWXYZ"
)

type Msg struct {
	T    string          `json:"t"`
	Code string          `json:"code,omitempty"`
	Key  string          `json:"key,omitempty"`
	ID   int             `json:"id"`
	To   int             `json:"to,omitempty"`
	N    float64         `json:"n,omitempty"`
	Why  string          `json:"why,omitempty"`
	D    json.RawMessage `json:"d,omitempty"`
}

type Player struct {
	id   int
	key  string
	conn *Conn
	gone *time.Timer
}

type Room struct {
	code string
	p    map[int]*Player // 0 is the host
	next int
}

type Hub struct {
	mu    sync.Mutex
	rooms map[string]*Room
}

func pick(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = letters[int(b[i])%len(letters)]
	}
	return string(b)
}
func secret() string { b := make([]byte, 16); _, _ = rand.Read(b); return hex.EncodeToString(b) }

func (p *Player) say(m Msg) {
	if p.conn != nil {
		b, _ := json.Marshal(m)
		p.conn.Send(1, b)
	}
}

func okCode(c string) bool {
	if len(c) != 4 {
		return false
	}
	for _, x := range c {
		if x < 'A' || x > 'Z' {
			return false
		}
	}
	return true
}

// enter handles the first message: open a room, join one, or come back to one.
func (h *Hub) enter(m Msg, c *Conn) (*Room, *Player, string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	switch m.T {
	case "host":
		if len(h.rooms) >= maxRooms {
			return nil, nil, "full"
		}
		code := pick(4)
		for h.rooms[code] != nil {
			code = pick(4)
		}
		r := &Room{code: code, p: map[int]*Player{}, next: 1}
		p := &Player{key: secret(), conn: c}
		r.p[0] = p
		h.rooms[code] = r
		p.say(Msg{T: "in", Code: code, Key: p.key})
		return r, p, ""
	case "join":
		r := h.rooms[m.Code]
		if r == nil {
			return nil, nil, "none"
		}
		if len(r.p) >= maxPlayers {
			return nil, nil, "crowded"
		}
		p := &Player{id: r.next, key: secret(), conn: c}
		if r.next++; r.next > 250 {
			return nil, nil, "crowded"
		}
		r.p[p.id] = p
		p.say(Msg{T: "in", Code: r.code, ID: p.id, Key: p.key})
		if o := r.p[0]; o != nil {
			o.say(Msg{T: "peer", ID: p.id, D: m.D})
		}
		return r, p, ""
	case "back":
		r := h.rooms[m.Code]
		if r == nil { // another copy of the server had this room: the host may open it again here
			if m.ID != 0 || !okCode(m.Code) || len(m.Key) != 32 || len(h.rooms) >= maxRooms {
				return nil, nil, "none"
			}
			r = &Room{code: m.Code, p: map[int]*Player{}, next: 100}
			r.p[0] = &Player{key: m.Key}
			h.rooms[m.Code] = r
		}
		p := r.p[m.ID]
		if p == nil || subtle.ConstantTimeCompare([]byte(p.key), []byte(m.Key)) != 1 {
			return nil, nil, "none"
		}
		if p.gone != nil {
			p.gone.Stop()
			p.gone = nil
		}
		if p.conn != nil {
			p.conn.Close()
		}
		p.conn = c
		p.say(Msg{T: "in", Code: r.code, ID: p.id, Key: p.key})
		return r, p, ""
	}
	return nil, nil, "what"
}

func (h *Hub) remove(r *Room, p *Player, why string) { // with the lock held
	if r.p[p.id] != p {
		return
	}
	delete(r.p, p.id)
	if p.id == 0 {
		for _, o := range r.p {
			o.say(Msg{T: "over", Why: why})
		}
	} else if o := r.p[0]; o != nil {
		o.say(Msg{T: "left", ID: p.id, Why: why})
	}
	if p.id == 0 || len(r.p) == 0 {
		if h.rooms[r.code] == r {
			delete(h.rooms, r.code)
		}
	}
}

func (h *Hub) drop(r *Room, p *Player, c *Conn, now bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if p.conn != c {
		return // already back on a new line
	}
	p.conn = nil
	if now {
		h.remove(r, p, "bye")
		return
	}
	p.gone = time.AfterFunc(grace, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		if p.conn == nil {
			h.remove(r, p, "line")
		}
	})
}

func (h *Hub) serve(w http.ResponseWriter, req *http.Request) {
	c, err := upgrade(w, req)
	if err != nil {
		return
	}
	defer c.Close()
	op, b, err := c.Read()
	var m Msg
	if err != nil || op != 1 || json.Unmarshal(b, &m) != nil {
		return
	}
	r, p, why := h.enter(m, c)
	if r == nil {
		b, _ := json.Marshal(Msg{T: "no", Why: why})
		c.Send(1, b)
		time.Sleep(300 * time.Millisecond)
		return
	}
	bye := false
	defer func() { h.drop(r, p, c, bye) }()
	count, bytes, since := 0, 0, time.Now()
	for {
		op, b, err := c.Read()
		if err != nil {
			return
		}
		if time.Since(since) > time.Second {
			count, bytes, since = 0, 0, time.Now()
		}
		count++
		bytes += len(b)
		if count > 900 || bytes > 1<<20 {
			return // far more than the game ever sends
		}
		if op == 2 { // the game itself, for a player without a direct line: [who][0 lite, 1 pro][...]
			if len(b) < 3 {
				continue
			}
			h.mu.Lock()
			var to *Conn
			if q := r.p[int(b[0])]; q != nil && q != p && (p.id == 0 || q.id == 0) {
				to = q.conn
			}
			h.mu.Unlock()
			if to != nil {
				b[0] = byte(p.id)
				if b[1] == 0 {
					to.State(byte(p.id), b)
				} else {
					to.Send(2, b)
				}
			}
			continue
		}
		var m Msg
		if json.Unmarshal(b, &m) != nil {
			return
		}
		switch m.T {
		case "sig":
			h.mu.Lock()
			if q := r.p[m.To]; q != nil && q != p && (p.id == 0 || q.id == 0) {
				q.say(Msg{T: "sig", ID: p.id, D: m.D})
			}
			h.mu.Unlock()
		case "ping":
			h.mu.Lock()
			p.say(Msg{T: "pong", N: m.N})
			h.mu.Unlock()
		case "bye":
			bye = true
			return
		}
	}
}

func main() {
	h := &Hub{rooms: map[string]*Room{}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /rooms/ws", h.serve)
	mux.HandleFunc("GET /rooms/ok", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Access-Control-Allow-Origin", "*")
		_, _ = w.Write([]byte(`{"ok":true,"name":"WebGocket rooms"}`))
	})
	if dir := os.Getenv("SITE"); dir != "" { // for trying it at home
		mux.Handle("GET /", http.FileServer(http.Dir(dir)))
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "7860"
	}
	log.Println("WebGocket rooms on port", port)
	s := &http.Server{Addr: ":" + port, Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(s.ListenAndServe())
}
