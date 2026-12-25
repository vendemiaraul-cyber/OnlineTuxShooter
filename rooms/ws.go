package main

// A small WebSocket (RFC 6455) on the standard library only. Every player has a
// queue: control messages always get through, but a game-state packet is thrown
// away when a newer one is waiting. Late positions are useless, so they never pile up.

import (
	"bufio"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

const maxMsg = 64 << 10

type Conn struct {
	c     net.Conn
	r     *bufio.Reader
	mu    sync.Mutex
	must  [][]byte        // sure to arrive, in order
	state map[byte][]byte // newest packet of each sender
	order []byte
	wake  chan struct{}
	dead  chan struct{}
	once  sync.Once
}

func sameSite(r *http.Request) bool {
	o := r.Header.Get("Origin")
	if o == "" {
		return true // not a browser
	}
	u, err := url.Parse(o)
	if err != nil {
		return false
	}
	if u.Host == r.Host || u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" {
		return true
	}
	for _, h := range strings.Split(os.Getenv("SITES"), ",") { // the game's own addresses, such as game.example.com
		if h != "" && u.Scheme == "https" && u.Host == strings.TrimSpace(h) {
			return true
		}
	}
	return false
}

func upgrade(w http.ResponseWriter, r *http.Request) (*Conn, error) {
	key := r.Header.Get("Sec-WebSocket-Key")
	if key == "" || !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		http.Error(w, "WebSocket only", http.StatusUpgradeRequired)
		return nil, errors.New("no upgrade")
	}
	if !sameSite(r) {
		http.Error(w, "wrong site", http.StatusForbidden)
		return nil, errors.New("origin")
	}
	c, rw, err := http.NewResponseController(w).Hijack()
	if err != nil {
		http.Error(w, "cannot upgrade", http.StatusInternalServerError)
		return nil, err
	}
	_ = c.SetDeadline(time.Time{})
	h := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	_, err = c.Write([]byte("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + base64.StdEncoding.EncodeToString(h[:]) + "\r\n\r\n"))
	if err != nil {
		c.Close()
		return nil, err
	}
	k := &Conn{c: c, r: rw.Reader, state: map[byte][]byte{}, wake: make(chan struct{}, 1), dead: make(chan struct{})}
	go k.pump()
	return k, nil
}

func (k *Conn) Close() { k.once.Do(func() { close(k.dead); k.c.Close() }) }

func (k *Conn) poke() {
	select {
	case k.wake <- struct{}{}:
	default:
	}
}

func frame(op byte, p []byte) []byte {
	n := len(p)
	b := make([]byte, 0, n+10)
	b = append(b, 0x80|op)
	switch {
	case n < 126:
		b = append(b, byte(n))
	case n < 1<<16:
		b = append(b, 126, byte(n>>8), byte(n))
	default:
		b = append(b, 127)
		b = binary.BigEndian.AppendUint64(b, uint64(n))
	}
	return append(b, p...)
}

// Send queues something that must arrive.
func (k *Conn) Send(op byte, p []byte) {
	k.mu.Lock()
	if len(k.must) > 600 { // this player stopped reading
		k.mu.Unlock()
		k.Close()
		return
	}
	k.must = append(k.must, frame(op, p))
	k.mu.Unlock()
	k.poke()
}

// State queues a packet that a newer one from the same sender may replace.
func (k *Conn) State(from byte, p []byte) {
	k.mu.Lock()
	if _, ok := k.state[from]; !ok {
		k.order = append(k.order, from)
	}
	k.state[from] = frame(2, p)
	k.mu.Unlock()
	k.poke()
}

func (k *Conn) pump() {
	t := time.NewTicker(20 * time.Second)
	defer t.Stop()
	defer k.Close()
	for {
		select {
		case <-k.dead:
			return
		case <-t.C:
			k.Send(9, nil)
		case <-k.wake:
		}
		for {
			k.mu.Lock()
			var b []byte
			if len(k.must) > 0 {
				b = k.must[0]
				k.must = k.must[1:]
			} else if len(k.order) > 0 {
				f := k.order[0]
				k.order = k.order[1:]
				b = k.state[f]
				delete(k.state, f)
			}
			k.mu.Unlock()
			if b == nil {
				break
			}
			_ = k.c.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if _, err := k.c.Write(b); err != nil {
				return
			}
		}
	}
}

// Read gives the next whole message: 1 is text, 2 is binary.
func (k *Conn) Read() (byte, []byte, error) {
	var op byte
	var msg []byte
	for {
		_ = k.c.SetReadDeadline(time.Now().Add(60 * time.Second))
		var h [2]byte
		if _, err := io.ReadFull(k.r, h[:]); err != nil {
			return 0, nil, err
		}
		n := uint64(h[1] & 127)
		if h[1]&128 == 0 || h[0]&0x70 != 0 {
			return 0, nil, errors.New("bad frame")
		}
		var x [8]byte
		if n == 126 {
			if _, err := io.ReadFull(k.r, x[:2]); err != nil {
				return 0, nil, err
			}
			n = uint64(binary.BigEndian.Uint16(x[:2]))
		} else if n == 127 {
			if _, err := io.ReadFull(k.r, x[:8]); err != nil {
				return 0, nil, err
			}
			n = binary.BigEndian.Uint64(x[:8])
		}
		if n > maxMsg || uint64(len(msg))+n > maxMsg {
			return 0, nil, errors.New("too big")
		}
		var m [4]byte
		if _, err := io.ReadFull(k.r, m[:]); err != nil {
			return 0, nil, err
		}
		p := make([]byte, n)
		if _, err := io.ReadFull(k.r, p); err != nil {
			return 0, nil, err
		}
		for i := range p {
			p[i] ^= m[i&3]
		}
		switch o := h[0] & 15; o {
		case 8:
			return 0, nil, io.EOF
		case 9:
			if len(p) > 125 {
				return 0, nil, errors.New("bad ping")
			}
			k.Send(10, p)
			continue
		case 10:
			continue
		case 0:
			if op == 0 {
				return 0, nil, errors.New("stray piece")
			}
		case 1, 2:
			if op != 0 {
				return 0, nil, errors.New("mixed pieces")
			}
			op = o
		default:
			return 0, nil, errors.New("unknown frame")
		}
		msg = append(msg, p...)
		if h[0]&128 != 0 {
			return op, msg, nil
		}
	}
}
