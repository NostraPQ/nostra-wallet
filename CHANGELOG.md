# Website wallet: what changed

The files of every release are listed and signed in `releases/`. How to check them: [VERIFY.md](VERIFY.md).

## 19g (21 December 2026)

**Amounts and requests**

- An amount written like `0,500` was read as 500, also in a payment link. Now the wallet asks for a dot: 0.5. `1,500` can be read
  two ways, so the wallet asks: 1500 or 1.5. The same when a phone's comma key typed it.
- Receive never keeps an old code on screen: a note too long for the code is said.
- Payment links work in capitals, and a wrong amount in one is explained. A request names its network first, so it isn't lost
  when a link is cut short.
- A request made for one network never stays on the form when you switch to the other, and an amount typed for one address is
  never offered for another.

**A node that isn't yours**

- A payment stays on this device's list until it surely can't go in any more, even if the node says it is in a block. Paying the
  same address the same amount again asks first, and offers to send the first payment again. That one can only go in once.
- Everything a node answers is checked before the wallet shows it or signs with it, and an answer without an end is cut off.
- A block number that can't be right is said, and nothing is signed.

**Look-alike addresses**

- The wallet warns about an address that only looks like one you paid before, also when it sent you a tiny payment.
- Contact names that look the same as a saved one, or like the wallet's own words, are refused.
- "Is my key exposed?" finds a mistyped Bitcoin or Ethereum address by its checksum.

**Plain reasons**

- Send names the real cause: rewards still locked, a payment still waiting, too little for the Fast fee, a key change under way.
- No connection, too many questions and a wrong answer each have their own message, with the node's words marked as its own.
- Two tabs with the same wallet no longer write over each other's contacts, notes and account names.
- After an update the wallet opens without a connection right away: the new version is kept only when all of it is there.
- Good passwords in any script are accepted, and more easy ones are refused. What you typed stays when something goes wrong.

Thanks to Petrate ([github.com/devpetrate](https://github.com/devpetrate)) for reporting problems in the wallet to us privately.
