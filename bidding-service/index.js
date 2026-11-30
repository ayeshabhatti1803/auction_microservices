const express = require('express');
const { createClient } = require('redis');

const app = express();
app.use(express.json());

const publisher = createClient({ url: 'redis://redis:6379' });
const subscriber = publisher.duplicate();

let auctions = {};

async function start() {
  await publisher.connect();
  await subscriber.connect();

  await subscriber.subscribe('auctionevents', (message) => {
    const data = JSON.parse(message);
    if (data.event === 'AuctionCreated') {
      auctions[data.itemId] = { active: true, startingPrice: data.startingPrice, highestBid: data.startingPrice, userId: null };
    }
    if (data.event === 'AuctionClosed') {
      if (auctions[data.itemId]) auctions[data.itemId].active = false;
    }
    if (data.event === 'WinnerDeclared') {
      console.log('WinnerDeclared event received:', data);
    }
    console.log('Auction event received:', data);
  });

  app.post('/bid', (req, res) => {
    const { itemId, userId, bid } = req.body;
    const auction = auctions[itemId];
    if (!auction || !auction.active) return res.status(400).send('Auction is not active');
    if (typeof bid !== 'number' || bid <= auction.highestBid) return res.status(400).send('Bid must be higher than current highest bid');

    auction.highestBid = bid;
    auction.userId = userId;
    publisher.publish('highestbidder', JSON.stringify({ event: 'HighestBidder', itemId, userId, bid }));
    res.json({ message: 'Bid accepted', itemId, userId, bid });
  });

  app.listen(3002, () => console.log('Bidding Service running on port 3002'));
}

start();
