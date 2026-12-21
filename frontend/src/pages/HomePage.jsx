import React from 'react'
import { Container, Row, Col } from 'react-bootstrap'

const HomePage = () => {
    return (
        <div>
            <Container>
                <Row>
                    <Col xs={8} className="m-auto">
                        <div className="homepage-content text-center mt-60">
                            <h1>
                                <span >Complete AI Tester | Create Bugs free app | Know Who did what feature.</span>
                            </h1>
                            <p className="t-lightgray">
                                Verita is an AI-powered testing platform that helps you create bug-free applications by automating the testing process and providing insights into who made changes to your codebase.
                            </p>
                        </div>
                    </Col>
                </Row>
            </Container>
        </div>
    )
}

export default HomePage