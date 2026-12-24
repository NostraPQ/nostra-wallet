# Website wallet: what changed

The files of every release are listed and signed in `releases/`. How to check them: [VERIFY.md](VERIFY.md).

## 19h (24 December 2026)

**Sending**

- The wallet signs with the key set your account's last payment proves, not with the one a node names. While a key change is
  still waiting, it asks you to send after the next block.
- On the mainnet, if the node seems more than a day behind, Send says so and asks before you sign: such a payment may never arrive.
- A payment link that ends at its “?” or at “network=”, or that names two networks or two amounts, is refused instead of half filled in.
- A payment link that can’t be read clears the Send form, so an earlier request never stays in it.
- An earlier payment that was looked up while the wallet was locked is checked again once it is unlocked.

**Your wallet file and words**

- “Show my words” asks for the newest password, also in a tab that was open before the change.
- Two tabs changing the password at the same time: the second one is refused, and nothing is written over.
- The timer that hides your 24 words belongs to the words it was started for. It no longer hides words you show again later.

**Numbers and words on screen**

- Received, Sent and fees count only payments that are in a block, and say when only the newest 50 are counted.
- A final payment's block count goes on. Times never read "60 s" or "1 h 60 min".
- The faucet's answer is right also when the browser can't store anything.
- When nothing was signed, both seals say "Not signed".
- "Is my key exposed?" also finds a Bitcoin address with extra 1s in front.

Thanks to everyone who reported problems to us privately.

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
