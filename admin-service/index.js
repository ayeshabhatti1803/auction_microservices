const express = require('express');
const { createClient } = require('redis');

const app = express();
app.use(express.json());

const publisher = createClient({ url: 'redis://redis:6379' });
const subscriber = publisher.duplicate();

let items = {};
let highestBids = {};

async function start() {
  await publisher.connect();
  await subscriber.connect();

  await subscriber.subscribe('highestbidder', (message) => {
    const data = JSON.parse(message);
    highestBids[data.itemId] = data;
    console.log('HighestBidder event received:', data);
  });

  app.post('/additem', (req, res) => {
    const { itemId, name, startingPrice } = req.body;
    if (!itemId || !name || startingPrice === undefined) {
      return res.status(400).send('itemId, name and startingPrice are required');
    }
    items[itemId] = { name, startingPrice, isongoing: false, iscompleted: false };
    res.send('Item added');
  });

  app.post('/startauction', async (req, res) => {
    const { itemId } = req.body;
    const item = items[itemId];
    if (!item) return res.status(404).send('Item not found');
    if (item.isongoing || item.iscompleted) return res.status(400).send('Auction cannot be started');

    item.isongoing = true;
    await publisher.publish('auctionevents', JSON.stringify({ event: 'AuctionCreated', itemId, startingPrice: item.startingPrice }));
    res.send('Auction started');
  });

  app.post('/endauction', async (req, res) => {
    const { itemId } = req.body;
    const item = items[itemId];
    if (!item) return res.status(404).send('Item not found');
    if (!item.isongoing || item.iscompleted) return res.status(400).send('Auction is not running');

    item.isongoing = false;
    item.iscompleted = true;
    await publisher.publish('auctionevents', JSON.stringify({ event: 'AuctionClosed', itemId }));
    const winner = highestBids[itemId] || null;
    await publisher.publish('auctionevents', JSON.stringify({ event: 'WinnerDeclared', itemId, winner }));
    res.json({ message: 'Auction ended', winner });
  });

  app.get('/items', (req, res) => res.json(items));
  app.listen(3000, () => console.log('Admin Service running on port 3000'));
}

start();
