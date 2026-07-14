import aio_pika
import json
import structlog
from app.config.settings import get_settings

logger = structlog.get_logger()
settings = get_settings()

class MessageQueue:
    def __init__(self):
        self.connection = None
        self.channel = None
    
    async def connect(self):
        try:
            self.connection = await aio_pika.connect_robust(settings.rabbitmq_url)
            self.channel = await self.connection.channel()
            await self.channel.declare_queue("ai.response", durable=True)
            await self.channel.declare_queue("conversation.events", durable=True)
            logger.info("Connected to RabbitMQ")
        except Exception as e:
            logger.error("Failed to connect to RabbitMQ", error=str(e))
    
    async def disconnect(self):
        if self.connection:
            await self.connection.close()
    
    async def publish(self, queue: str, message: dict):
        if not self.channel:
            logger.warning("RabbitMQ not connected, skipping publish")
            return
        await self.channel.declare_queue(queue, durable=True)
        await self.channel.default_exchange.publish(
            aio_pika.Message(body=json.dumps(message).encode()),
            routing_key=queue,
        )
    
    async def consume_messages(self, agent_manager):
        if not self.channel:
            return
        
        queue = await self.channel.declare_queue("conversation.events", durable=True)
        async with queue.iterator() as queue_iter:
            async for message in queue_iter:
                async with message.process():
                    try:
                        data = json.loads(message.body.decode())
                        event = data.get("event")
                        
                        if event == "message.received":
                            await agent_manager.process_message(data["data"])
                        elif event == "conversation.ended":
                            await agent_manager.handle_conversation_end(data["data"])
                    except Exception as e:
                        logger.error("Error processing message", error=str(e))
