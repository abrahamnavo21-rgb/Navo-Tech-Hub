title: How Computer Networks Work
subject: Networks
level: Beginner
version: 1
summary: Follow a message from your phone to a website and back. Learn about addresses, packets, routers, and why a local network still works without internet.
author: Navo Tech Hub
source: Original sample course
licence: Sample course, free to use and share
---
# What a network is
A **network** is two or more devices that can send information to each other. Two laptops joined by a cable make a network. So do all the phones connected to one Wi-Fi router.

## Local and wide networks
- A **LAN** (local area network) covers a small place, such as a home, a school or an office
- A **WAN** (wide area network) joins networks over long distances, such as between cities

The **internet** is a very large network made by joining many networks together.

## A network without internet
Wi-Fi and internet are not the same thing. Wi-Fi is a way to join a local network by radio. The internet is what you can reach if that local network is connected to the outside world.

This matters in places where the internet is slow or expensive. A school can place its lessons on one computer, connect it to a Wi-Fi router, and let students open those lessons on their phones. No internet connection is needed.

## Clients and servers
A device that asks for something is a **client**. A device that answers is a **server**. When your phone opens a website, your phone is the client. A server is not a special kind of machine: an ordinary laptop can be one if it runs the right program.

? A school has a Wi-Fi router but no internet. Can students open lessons stored on a school computer?
* Yes, if the computer shares them on the local network
- No, Wi-Fi only works with internet
- Only if every student buys data
> Devices on the same local network can reach each other without internet.

? Which one is a LAN?
- The link between offices in two countries
* The network inside one school building
- The whole internet
> A local area network covers a small place.

? Your phone asks a website for a page. What is your phone?
- The server
- The router
* The client
> The client asks and the server answers.

# Addresses and names
To deliver a letter you need an address. Networks are the same.

## IP addresses
Every device on a network has an **IP address**. The older and still common kind, IPv4, is four numbers from 0 to 255:

```
192.168.1.20
```

IPv4 allows about 4.3 billion addresses, which is not enough for every device in the world. The newer kind, **IPv6**, is much longer and allows vastly more.

## Private addresses
Some addresses are set aside for local networks. Addresses that begin with `192.168.` are one example. Many homes can use the same private address, because those addresses are not used on the public internet. The router shares one public address between all the devices behind it. This is called **NAT**, network address translation.

## Names instead of numbers
People remember names better than numbers. The **DNS**, or domain name system, turns a name such as `example.com` into an IP address.

1. You type a name into the browser.
2. Your device asks a DNS server for the address.
3. The DNS server replies with the IP address.
4. Your device contacts that address.

If DNS stops working, websites can seem to be down even though your connection is fine.

? What does DNS do?
- Makes Wi-Fi faster
* Turns a name into an IP address
- Protects your password
> DNS works like a list of contacts: you look up a name and get a number.

? Which of these is a private address?
* 192.168.1.20
- 192.168.1.300
- example.com
> It begins with 192.168. The second is not valid, because each number can be at most 255.

? Why was IPv6 created?
- To replace Wi-Fi
- To make addresses easier to remember
* Because IPv4 does not have enough addresses
> IPv4 allows about 4.3 billion addresses. IPv6 allows vastly more.

# Packets and routers
Large pieces of information are not sent in one go. They are cut into small pieces called **packets**.

## Why packets
- Many people can share one line, because their packets take turns
- If one packet is lost, only that packet is sent again
- Packets can go around a broken part of the network

Each packet carries the address it came from, the address it is going to, and a piece of the data.

## What a router does
A **router** joins networks together. When a packet arrives, the router reads the destination address and passes the packet to the next router that is closer to it. A packet may go through many routers before it arrives.

## TCP and UDP
| | TCP | UDP |
| Checks that data arrived | Yes | No |
| Puts data in order | Yes | No |
| Good for | Web pages, files, email | Live calls, games |

With **TCP**, missing packets are noticed and sent again. With **UDP**, they are not. In a live call that is often better: a tiny gap in the sound is less annoying than a long wait.

## Speed has two parts
**Bandwidth** is how much data can pass each second. **Latency** is how long one message takes to arrive. Satellite internet can have high bandwidth and still feel slow in a call, because the signal travels a long way.

? One packet of a file is lost while using TCP. What happens?
- The whole file is sent again
* That packet is sent again
- The file is saved with a gap
> TCP notices what is missing and asks only for that part.

? What does a router read to decide where to send a packet?
* The destination address
- The name of the user
- The size of the screen
> The router passes the packet towards its destination address.

? A video call has long delays, but large downloads are fast. What is the problem?
- Low bandwidth
- No DNS
* High latency
> Fast downloads show good bandwidth. Delay is latency.

# Staying safe on a network
Packets pass through many devices that you do not control. Without protection, someone in between could read them.

## Encryption
**Encryption** scrambles data so that only the right receiver can read it. A web address that begins with `https://` uses encryption. One that begins with `http://` does not.

HTTPS protects the information on its way. It does not prove that the website is honest. A dishonest website can use HTTPS too, so always check the name in the address.

## Public Wi-Fi
On a shared network, take care:
- Make sure the address begins with `https://` before you type a password
- Do not ignore a browser warning about a certificate
- Turn off file sharing on your laptop

## Firewalls
A **firewall** checks traffic and blocks what the rules do not allow. Your router and your laptop probably both have one.

## Good habits
1. Use a different password for each important account.
2. Turn on two-step sign-in where you can. Even if someone learns your password, they still need the second step.
3. Install updates. Many attacks use faults that have already been corrected.
4. Be careful with messages that rush you. Tricking people is often easier than breaking a computer.

? What does https:// tell you?
- The website is honest
* The connection is encrypted
- The website is free
> HTTPS protects data on its way. It does not prove the owner is honest.

? Why does two-step sign-in help?
* A stolen password alone is not enough to get in
- It makes your password longer
- It hides your IP address
> The attacker would also need the second step, such as a code on your phone.

? Why should you install updates?
- They always make a computer faster
- They remove the need for passwords
* They correct faults that attackers use
> Many attacks work only on software that has not been updated.
